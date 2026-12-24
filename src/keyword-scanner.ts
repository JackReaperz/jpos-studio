import { redactNric } from "./pdf-engine";
import { PRODUCT_CATALOG, type KeywordRule } from "./product-catalog";

export interface KeywordDetection {
  ruleId: string;
  severity: KeywordRule["severity"];
  title_en: string;
  title_bm: string;
  body_en: string;
  body_bm: string;
  matchedKeyword: string;
  snippet: string;
  page: number;
}

interface TrieNode {
  next: Map<string, number>;
  fail: number;
  outputs: Array<{ rule: KeywordRule; keyword: string }>;
}

/**
 * Zero-dependency Aho-Corasick multi-keyword automaton for single-pass O(n + m)
 * case-insensitive scanning across extracted PDF pages.
 */
export class KeywordScanner {
  private readonly nodes: TrieNode[];

  constructor(rules: ReadonlyArray<KeywordRule> = PRODUCT_CATALOG.keyword_rules) {
    this.nodes = [{ next: new Map(), fail: 0, outputs: [] }];

    for (const rule of rules) {
      for (const rawKw of rule.keywords) {
        const kw = rawKw.trim().toLowerCase();
        if (!kw) continue;
        let state = 0;
        for (let i = 0; i < kw.length; i++) {
          const ch = kw[i];
          let nextState = this.nodes[state].next.get(ch);
          if (nextState === undefined) {
            nextState = this.nodes.length;
            this.nodes.push({ next: new Map(), fail: 0, outputs: [] });
            this.nodes[state].next.set(ch, nextState);
          }
          state = nextState;
        }
        this.nodes[state].outputs.push({ rule, keyword: rawKw });
      }
    }

    // BFS to build failure links
    const queue: number[] = [];
    for (const nextState of this.nodes[0].next.values()) {
      this.nodes[nextState].fail = 0;
      queue.push(nextState);
    }

    let head = 0;
    while (head < queue.length) {
      const current = queue[head++];
      for (const [ch, target] of this.nodes[current].next.entries()) {
        queue.push(target);
        let fallback = this.nodes[current].fail;
        while (fallback > 0 && !this.nodes[fallback].next.has(ch)) {
          fallback = this.nodes[fallback].fail;
        }
        const failTarget = this.nodes[fallback].next.get(ch) ?? 0;
        this.nodes[target].fail = failTarget;
        if (this.nodes[failTarget].outputs.length > 0) {
          this.nodes[target].outputs.push(...this.nodes[failTarget].outputs);
        }
      }
    }
  }

  private extractSnippet(text: string, endIdx: number, kwLen: number): string {
    const start = Math.max(0, endIdx - kwLen - 28);
    const end = Math.min(text.length, endIdx + 36);
    const raw = text.slice(start, end).replace(/\s+/g, " ").replace(/\u2014/g, " - ").trim();
    return redactNric(raw);
  }

  public scanPages(pages: ReadonlyArray<string>): KeywordDetection[] {
    const found = new Map<string, KeywordDetection>();

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const original = String(pages[pageIdx] || "");
      if (!original) continue;
      const lower = original.toLowerCase();
      let state = 0;

      for (let i = 0; i < lower.length; i++) {
        const ch = lower[i];
        while (state > 0 && !this.nodes[state].next.has(ch)) {
          state = this.nodes[state].fail;
        }
        state = this.nodes[state].next.get(ch) ?? 0;
        const outputs = this.nodes[state].outputs;
        if (outputs.length > 0) {
          for (const out of outputs) {
            if (found.has(out.rule.id)) continue;
            found.set(out.rule.id, {
              ruleId: out.rule.id,
              severity: out.rule.severity,
              title_en: out.rule.title_en,
              title_bm: out.rule.title_bm,
              body_en: out.rule.body_en,
              body_bm: out.rule.body_bm,
              matchedKeyword: out.keyword,
              snippet: this.extractSnippet(original, i + 1, out.keyword.length),
              page: pageIdx + 1,
            });
          }
        }
      }
    }

    return Array.from(found.values());
  }

  public scanText(text: string): KeywordDetection[] {
    return this.scanPages([text]);
  }
}

export const defaultKeywordScanner = new KeywordScanner();
