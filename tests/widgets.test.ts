import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { HOSTED_APPS } from "./registry.js";
import type { SeedMcpAppSpec } from "@onedock/kit";

interface FakeElement {
  tagName: string;
  id: string;
  type: string;
  className: string;
  value: string;
  min: string;
  max: string;
  step: string;
  hidden: boolean;
  disabled: boolean;
  checked: boolean;
  children: FakeElement[];
  readonly options: FakeElement[];
  dataset: Record<string, string>;
  style: {
    width?: string;
    color?: string;
    background?: string;
    vars: Record<string, string>;
    setProperty(k: string, v: string): void;
  };
  textContent: string;
  innerHTML: string;
  _innerHTMLWrites: number;
  classList: {
    add(...cls: string[]): void;
    remove(...cls: string[]): void;
    toggle(cls: string, force?: boolean): boolean;
    contains(cls: string): boolean;
  };
  setAttribute(k: string, v: string): void;
  getAttribute(k: string): string | null;
  appendChild(child: FakeElement): FakeElement;
  addEventListener(type: string, fn: (ev?: unknown) => void): void;
  dispatch(type: string): void;
  getBoundingClientRect(): { height: number };
  querySelectorAll(sel: string): FakeElement[];
  querySelector(sel: string): FakeElement | null;
  _textTree(): string;
}

function makeFakeElement(tag: string, id = ""): FakeElement {
  const attrs = new Map<string, string>();
  const listeners = new Map<string, Array<(ev?: unknown) => void>>();
  const classes = new Set<string>();
  let ownText = "";

  const el: FakeElement = {
    tagName: tag.toUpperCase(),
    id,
    type: "",
    className: "",
    value: "",
    min: "",
    max: "",
    step: "",
    hidden: false,
    disabled: false,
    checked: false,
    children: [],
    get options() {
      return el.children;
    },
    dataset: {},
    style: {
      vars: {},
      setProperty(k: string, v: string) {
        this.vars[k] = v;
      },
    },
    _innerHTMLWrites: 0,
    get textContent() {
      if (el.children.length === 0) return ownText;
      return ownText + el.children.map((c) => c.textContent).join("");
    },
    set textContent(v: string) {
      ownText = String(v);
      el.children = [];
    },
    get innerHTML() {
      return "";
    },
    set innerHTML(_v: string) {
      el._innerHTMLWrites += 1;
      el.children = [];
    },
    classList: {
      add(...cls: string[]) {
        for (const c of cls) if (c) classes.add(c);
        el.className = Array.from(classes).join(" ");
      },
      remove(...cls: string[]) {
        for (const c of cls) classes.delete(c);
        el.className = Array.from(classes).join(" ");
      },
      toggle(cls: string, force?: boolean) {
        const shouldHave = force !== undefined ? force : !classes.has(cls);
        if (shouldHave) classes.add(cls);
        else classes.delete(cls);
        el.className = Array.from(classes).join(" ");
        return shouldHave;
      },
      contains(cls: string) {
        return classes.has(cls);
      },
    },
    setAttribute(k: string, v: string) {
      const sv = String(v);
      attrs.set(k, sv);
      if (k === "id") el.id = sv;
      if (k === "type") el.type = sv;
      if (k === "class") {
        el.className = sv;
        classes.clear();
        for (const c of sv.split(/\s+/).filter(Boolean)) classes.add(c);
      }
      if (k === "value") el.value = sv;
      if (k === "min") el.min = sv;
      if (k === "max") el.max = sv;
      if (k === "step") el.step = sv;
      if (k === "hidden") el.hidden = true;
      if (k.startsWith("data-")) {
        const key = k.slice(5).replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
        el.dataset[key] = sv;
      }
    },
    getAttribute(k: string) {
      return attrs.has(k) ? attrs.get(k)! : null;
    },
    appendChild(child: FakeElement) {
      el.children.push(child);
      return child;
    },
    addEventListener(type: string, fn: (ev?: unknown) => void) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type)!.push(fn);
    },
    dispatch(type: string) {
      for (const fn of listeners.get(type) ?? []) fn({ target: el });
    },
    getBoundingClientRect() {
      return { height: 240 };
    },
    querySelectorAll(sel: string) {
      const results: FakeElement[] = [];
      const attrMatch = sel.match(/^\[([a-z0-9-]+)\]$/i);
      const walk = (node: FakeElement) => {
        for (const child of node.children) {
          if (attrMatch && child.getAttribute(attrMatch[1]!) !== null) results.push(child);
          else if (child.tagName.toLowerCase() === sel.toLowerCase()) results.push(child);
          walk(child);
        }
      };
      walk(el);
      return results;
    },
    querySelector(sel: string) {
      return el.querySelectorAll(sel)[0] ?? null;
    },
    _textTree() {
      return el.textContent;
    },
  };
  return el;
}

/**
 * Parses static element tags with `id="..."`, `hidden`, `value="..."`, and
 * `data-*` attributes from the widget HTML so each test runs against the real
 * rendered markup rather than a hand-written mock element map.
 */
function mountWidget(
  html: string,
  env?: { navigator?: unknown; execCommand?: (cmd: string) => boolean }
) {
  const byId: Record<string, FakeElement> = {};
  const allElements: FakeElement[] = [];
  const posted: Array<Record<string, unknown>> = [];
  const windowListeners = new Map<string, Array<(ev: unknown) => void>>();

  const tagRe = /<([a-z0-9]+)\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html)) !== null) {
    const tag = m[1]!.toLowerCase();
    if (["script", "style", "head", "meta", "title", "html", "body"].includes(tag)) continue;
    const rawAttrs = m[2] ?? "";
    const el = makeFakeElement(tag);
    const attrRe = /([a-z0-9-]+)(?:="([^"]*)")?/gi;
    let a: RegExpExecArray | null;
    while ((a = attrRe.exec(rawAttrs)) !== null) {
      const k = a[1]!;
      const v = a[2];
      if (k === "hidden") el.hidden = true;
      else if (k === "selected") el.checked = true;
      else if (v !== undefined) el.setAttribute(k, v);
    }
    if (el.id) byId[el.id] = el;
    allElements.push(el);
  }

  const colorSchemeMeta = makeFakeElement("meta");
  colorSchemeMeta.setAttribute("content", "light dark");
  const documentElement = makeFakeElement("html");
  const body = makeFakeElement("body");

  const document = {
    documentElement,
    body,
    getElementById(id: string) {
      return byId[id] ?? null;
    },
    querySelector(sel: string) {
      if (sel === 'meta[name="color-scheme"]') return colorSchemeMeta;
      return null;
    },
    querySelectorAll(sel: string) {
      const attrMatch = sel.match(/^\[([a-z0-9-]+)\]$/i);
      if (attrMatch) {
        return allElements.filter((el) => el.getAttribute(attrMatch[1]!) !== null);
      }
      return [];
    },
    createElement(tag: string) {
      return makeFakeElement(tag);
    },
    createElementNS(_ns: string, tag: string) {
      return makeFakeElement(tag);
    },
    createTextNode(txt: string) {
      const node = makeFakeElement("#text");
      node.textContent = txt;
      return node;
    },
    ...(env?.execCommand ? { execCommand: env.execCommand } : {}),
  };

  class FakeResizeObserver {
    observe() {}
  }

  const window = {
    parent: {
      postMessage(msg: Record<string, unknown>) {
        posted.push(msg);
      },
    },
    addEventListener(type: string, fn: (ev: unknown) => void) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type)!.push(fn);
    },
  };

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  expect(scriptMatch).toBeTruthy();

  vm.runInNewContext(scriptMatch![1]!, {
    window,
    document,
    ResizeObserver: FakeResizeObserver,
    URL,
    URLSearchParams,
    Map,
    Set,
    Promise,
    Object,
    Array,
    String,
    Boolean,
    Number,
    Math,
    Date,
    RegExp,
    parseInt,
    parseFloat,
    isFinite,
    isNaN,
    JSON,
    navigator: env?.navigator,
  });

  function sendToolResult(result: Record<string, unknown>) {
    for (const fn of windowListeners.get("message") ?? []) {
      fn({
        data: {
          jsonrpc: "2.0",
          method: "ui/notifications/tool-result",
          params: result,
        },
      });
    }
  }

  function sendToolInput(args: Record<string, unknown>) {
    for (const fn of windowListeners.get("message") ?? []) {
      fn({
        data: {
          jsonrpc: "2.0",
          method: "ui/notifications/tool-input",
          params: { arguments: args },
        },
      });
    }
  }

  function totalInnerHtmlWrites(): number {
    let sum = 0;
    const seen = new Set<FakeElement>();
    const visit = (el: FakeElement) => {
      if (seen.has(el)) return;
      seen.add(el);
      sum += el._innerHTMLWrites;
      for (const c of el.children) visit(c);
    };
    for (const el of allElements) visit(el);
    return sum;
  }

  return {
    byId,
    allElements,
    posted,
    documentElement,
    sendToolResult,
    sendToolInput,
    totalInnerHtmlWrites,
  };
}

function getSpec(slug: string): SeedMcpAppSpec {
  const found = HOSTED_APPS.find((s) => s.slug === slug);
  expect(found, `Missing seed app ${slug}`).toBeDefined();
  return found!;
}

const XSS_PAYLOAD = `<img src=x onerror=alert(1)> "quoted"`;

describe("Seed app rulebook compliance (Phase B)", () => {
  it("enforces static safety & layout rules across all 13 HTML bundles", () => {
    for (const spec of HOSTED_APPS) {
      expect(spec.html, `${spec.slug} innerHTML`).not.toMatch(/\.innerHTML\s*=/);
      expect(spec.html, `${spec.slug} 100vh`).not.toMatch(/\b100vh\b/i);
      expect(spec.html, `${spec.slug} scrollHeight`).not.toMatch(/documentElement\.scrollHeight/);
      expect(spec.html, `${spec.slug} external script`).not.toMatch(/<script\b[^>]*\bsrc\s*=/i);
      expect(spec.html, `${spec.slug} sendBeacon`).not.toMatch(/navigator\.sendBeacon/);
      expect(spec.html, `${spec.slug} sample-badge`).toContain('id="sample-badge"');
      expect(spec.html, `${spec.slug} onToolResult`).toContain("MCP_BRIDGE.onToolResult");
      expect(spec.html, `${spec.slug} onToolInput`).toContain("MCP_BRIDGE.onToolInput");
    }
  });

  it("decision-scorecard: scores custom choices safely, re-ranks live on slider edits, enforces 2-6 bounds, resets, copies with fallback, handles ties & errors", async () => {
    const spec = getSpec("decision-scorecard");
    const props = (
      spec.tools[0]!.inputSchema as {
        properties: {
          title: { description?: string };
          criteria: { items: { properties: Record<string, { description?: string }> } };
          options: {
            items: {
              properties: {
                name: { description?: string };
                scores: { description?: string; items?: { description?: string } };
              };
            };
          };
        };
      }
    ).properties;
    expect(props.title.description).toBeTruthy();
    expect(props.criteria.items.properties.name?.description).toBeTruthy();
    expect(props.criteria.items.properties.weight?.description).toBeTruthy();
    expect(props.options.items.properties.name?.description).toBeTruthy();
    expect(props.options.items.properties.scores.description).toBeTruthy();
    expect(props.options.items.properties.scores.items?.description).toBeTruthy();

    const clipboard = { text: "", blocked: false };
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const w = mountWidget(spec.html, {
      navigator: {
        clipboard: {
          writeText: async (text: string) => {
            if (clipboard.blocked) throw new Error("blocked");
            clipboard.text = text;
          },
        },
      },
    });
    expect(w.byId["content"]!.hidden).toBe(true);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);

    // Custom non-sample input with XSS payload in both option and factor names
    const customRes = spec.handleToolCall("open_decision_scorecard", {
      title: `Pick a Laptop ${XSS_PAYLOAD}`,
      criteria: [
        { name: `Battery ${XSS_PAYLOAD}`, weight: 5 },
        { name: "Price", weight: 2 },
      ],
      options: [
        { name: `AirBook ${XSS_PAYLOAD}`, scores: [9, 4] },
        { name: "ThriftBook", scores: [3, 10] },
      ],
    });
    expect(customRes.structuredContent?.isSample).toBe(false);
    w.sendToolResult(customRes as unknown as Record<string, unknown>);

    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);
    expect(w.totalInnerHtmlWrites()).toBe(0);
    expect(w.byId["board-title"]!.textContent).toContain(XSS_PAYLOAD);
    expect(w.byId["winner-name"]!.textContent).toContain(`AirBook ${XSS_PAYLOAD}`);
    expect(w.byId["bars"]!.textContent).not.toContain("Maple St Studio");
    expect(w.byId["flip-hint"]!.textContent).toMatch(/To flip the lead:/);

    // Drag Battery down to 2 and Price up to 5: ThriftBook flips cleanly into #1 immediately, keeping slider element identity
    const batterySlider = w.byId["criteria-list"]!.children[0]!.children[1]!.children[0]!;
    batterySlider.value = "2";
    batterySlider.dispatch("input");
    const priceSlider = w.byId["criteria-list"]!.children[1]!.children[1]!.children[0]!;
    priceSlider.value = "5";
    priceSlider.dispatch("input");
    expect(w.byId["criteria-list"]!.children[1]!.children[1]!.children[0]).toBe(priceSlider);
    expect(w.byId["winner-name"]!.textContent).toBe("ThriftBook");
    expect(w.byId["winner-score"]!.textContent).toBe("80.0 / 100");
    expect(w.byId["bars"]!.children[0]!.textContent).toContain("ThriftBook");

    // Edit AirBook Battery and Price scores in place: keeps input elements and updates pill / winner
    const airBatteryInput = w.byId["matrix-body"]!.children[0]!.children[1]!.children[0]!;
    airBatteryInput.value = "10";
    airBatteryInput.dispatch("input");
    expect(w.byId["matrix-body"]!.children[0]!.children[1]!.children[0]).toBe(airBatteryInput);
    expect(w.byId["matrix-body"]!.children[0]!.children[3]!.children[0]!.textContent).toBe("57.1");
    const airPriceInput = w.byId["matrix-body"]!.children[0]!.children[2]!.children[0]!;
    airPriceInput.value = "10";
    airPriceInput.dispatch("input");
    expect(w.byId["matrix-body"]!.children[0]!.children[3]!.children[0]!.textContent).toBe("100.0");
    expect(w.byId["winner-name"]!.textContent).toContain("AirBook");

    // Bounds: starts at 2 factors & 2 choices so Remove buttons are disabled
    expect(w.byId["criteria-list"]!.children[0]!.children[3]!.disabled).toBe(true);
    expect(w.byId["matrix-body"]!.children[0]!.children[4]!.children[0]!.disabled).toBe(true);

    // Add choices and factors up to 6 -> Add buttons disable at 6
    for (let k = 0; k < 4; k++) w.byId["add-factor-btn"]!.dispatch("click");
    for (let k = 0; k < 4; k++) w.byId["add-option-btn"]!.dispatch("click");
    expect(w.byId["criteria-list"]!.children.length).toBe(6);
    expect(w.byId["matrix-body"]!.children.length).toBe(6);
    expect(w.byId["add-factor-btn"]!.disabled).toBe(true);
    expect(w.byId["add-option-btn"]!.disabled).toBe(true);

    // Remove one factor & one choice -> back to 5, Add buttons re-enabled
    w.byId["criteria-list"]!.children[5]!.children[3]!.dispatch("click");
    w.byId["matrix-body"]!.children[5]!.children[7]!.children[0]!.dispatch("click");
    expect(w.byId["criteria-list"]!.children.length).toBe(5);
    expect(w.byId["matrix-body"]!.children.length).toBe(5);
    expect(w.byId["add-factor-btn"]!.disabled).toBe(false);
    expect(w.byId["add-option-btn"]!.disabled).toBe(false);

    // Reset restores original 2x2 custom snapshot
    w.byId["reset-btn"]!.dispatch("click");
    expect(w.byId["criteria-list"]!.children.length).toBe(2);
    expect(w.byId["matrix-body"]!.children.length).toBe(2);
    expect(w.byId["winner-name"]!.textContent).toContain("AirBook");

    // Copy summary success & blocked fallback
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(clipboard.text).toContain(`Pick a Laptop ${XSS_PAYLOAD}`);
    expect(clipboard.text).toContain("#1 AirBook");
    expect(w.byId["copy-status"]!.textContent).toBe("Summary copied.");
    expect(w.byId["summary-box"]!.hidden).toBe(true);

    clipboard.blocked = true;
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(w.byId["copy-status"]!.textContent).toContain("select the summary below");
    expect(w.byId["summary-box"]!.hidden).toBe(false);
    expect(w.byId["summary-box"]!.value).toContain("#1 AirBook");

    // Second tool-result replaces first completely, including tie detection
    const tieRes = spec.handleToolCall("open_decision_scorecard", {
      title: "Tie Check",
      criteria: [
        { name: "Speed", weight: 3 },
        { name: "Cost", weight: 3 },
      ],
      options: [
        { name: "Option Alpha", scores: [8, 4] },
        { name: "Option Beta", scores: [4, 8] },
      ],
    });
    w.sendToolResult(tieRes as unknown as Record<string, unknown>);
    expect(w.byId["winner-badge"]!.textContent).toBe("Tied for #1");
    expect(w.byId["winner-name"]!.textContent).toBe("Option Alpha & Option Beta");
    expect(w.byId["flip-hint"]!.textContent).toMatch(/tied/i);
    expect(w.byId["bars"]!.textContent).not.toContain("AirBook");
    expect(w.byId["summary-box"]!.hidden).toBe(true);

    // Empty input -> labelled sample ("3 Apartments"), raising Natural light to 5 flips Sunny Loft into #1
    const sampleRes = spec.handleToolCall("open_decision_scorecard", {});
    expect(sampleRes.structuredContent?.isSample).toBe(true);
    w.sendToolResult(sampleRes as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);
    expect(w.byId["winner-name"]!.textContent).toBe("Maple St Studio");
    const lightSlider = w.byId["criteria-list"]!.children[2]!.children[1]!.children[0]!;
    lightSlider.value = "5";
    lightSlider.dispatch("input");
    expect(w.byId["winner-name"]!.textContent).toBe("Sunny Loft");

    // Partial invalid sibling drops invalid entry and reports droppedCount
    const partialRes = spec.handleToolCall("open_decision_scorecard", {
      criteria: [
        { name: "Commute", weight: 4 },
        { name: "Rent", weight: 4 },
      ],
      options: [
        { name: "Good A", scores: [8, 7] },
        { name: "Good B", scores: [6, 9] },
        { name: "Bad Score", scores: [99, 5] },
      ],
    });
    expect(partialRes.structuredContent?.droppedCount).toBe(1);
    w.sendToolResult(partialRes as unknown as Record<string, unknown>);
    expect(w.byId["status"]!.textContent).toMatch(/1 invalid entry was left out/);

    // Invalid inputs return errors and hide content
    for (const badArgs of [
      { options: "not-an-array" },
      { options: [{ name: "A", scores: [5, 5] }, { name: "B", scores: [6, 6] }] },
      {
        criteria: [{ name: "Only one", weight: 3 }],
        options: [{ name: "A", scores: [5] }, { name: "B", scores: [6] }],
      },
      {
        criteria: [{ name: "C1", weight: 3 }, { name: "C2", weight: 3 }],
        options: [{ name: "Only one", scores: [5, 5] }],
      },
    ]) {
      const errRes = spec.handleToolCall("open_decision_scorecard", badArgs);
      expect(errRes.isError).toBe(true);
      w.sendToolResult(errRes as unknown as Record<string, unknown>);
      expect(w.byId["content"]!.hidden).toBe(true);
      expect(w.byId["status"]!.textContent).toMatch(/Invalid input/i);
    }
  });

  it("rice-matrix: renders custom items, handles XSS safely, keeps focus on edit, replaces on second result, labels sample & errors", () => {
    const spec = getSpec("rice-matrix");
    // Nested schema fully described
    const itemProps = (
      spec.tools[0]!.inputSchema as {
        properties: { items: { items: { properties: Record<string, { description?: string }> } } };
      }
    ).properties.items.items.properties;
    for (const k of ["name", "reach", "impact", "confidence", "effort"]) {
      expect(itemProps[k]?.description).toBeTruthy();
    }

    const w = mountWidget(spec.html);
    expect(w.byId["content"]!.hidden).toBe(true);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);

    // Custom distinctive input including XSS payload and zero confidence
    const customRes = spec.handleToolCall("open_rice_matrix", {
      items: [
        { name: `Zephyr ${XSS_PAYLOAD}`, reach: 5000, impact: 2, confidence: 100, effort: 1 },
        { name: "Zero Reach Feature", reach: 0, impact: 3, confidence: 0, effort: 2 },
      ],
    });
    expect(customRes.structuredContent?.isSample).toBe(false);
    w.sendToolResult(customRes as unknown as Record<string, unknown>);

    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);
    expect(w.totalInnerHtmlWrites()).toBe(0);

    const renderedText = w.byId["rice-body"]!.textContent;
    expect(renderedText).toContain(`Zephyr ${XSS_PAYLOAD}`);
    expect(renderedText).toContain("Zero Reach Feature");
    expect(renderedText).not.toContain("1-Click Onboarding Templates");

    // Edit reach of first row in place -> keeps element identity & updates score
    const firstRow = w.byId["rice-body"]!.children[0]!;
    const reachInput = firstRow.children[1]!.children[0]!;
    const originalScore = firstRow.children[5]!.children[0]!.textContent;
    expect(originalScore).toBe("10,000");
    reachInput.value = "2500";
    reachInput.dispatch("input");
    expect(w.byId["rice-body"]!.children[0]!.children[1]!.children[0]).toBe(reachInput);
    expect(firstRow.children[5]!.children[0]!.textContent).toBe("5,000");

    // Second result replaces first completely
    const secondRes = spec.handleToolCall("open_rice_matrix", {
      items: [{ name: "Nebula Search", reach: 1000, impact: 3, confidence: 50, effort: 1 }],
    });
    w.sendToolResult(secondRes as unknown as Record<string, unknown>);
    expect(w.byId["rice-body"]!.children.length).toBe(1);
    expect(w.byId["rice-body"]!.textContent).toContain("Nebula Search");
    expect(w.byId["rice-body"]!.textContent).not.toContain("Zephyr");

    // Empty input -> labelled sample
    const sampleRes = spec.handleToolCall("open_rice_matrix", {});
    expect(sampleRes.structuredContent?.isSample).toBe(true);
    w.sendToolResult(sampleRes as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    const quadrant = w.byId["quad-svg"]!;
    const dividerX = Number(quadrant.children[0]!.getAttribute("x1"));
    const billingLabel = quadrant.children.find((node) => node.textContent === "4. Self-Serve Team Billing")!;
    expect(Number(billingLabel.getAttribute("x"))).toBeGreaterThanOrEqual(dividerX + 8);

    // Invalid input -> error shown
    const errRes = spec.handleToolCall("open_rice_matrix", { items: "nope" });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
    expect(w.byId["status"]!.textContent).toMatch(/Invalid input/i);

    // Partial item drops invalid sibling and reports assumed defaults
    const partialRes = spec.handleToolCall("open_rice_matrix", {
      items: [{ name: "Partial OK", reach: 100 }, { name: "" }],
    });
    expect(partialRes.content[0]?.text).toMatch(/Assumed defaults/i);
    expect(partialRes.content[0]?.text).toMatch(/left out/i);
    w.sendToolResult(partialRes as unknown as Record<string, unknown>);
    expect(w.byId["status"]!.textContent).toMatch(/1 item was left out/);
  });

  it("runway-sandbox: accepts values above slider max (5,000,000), treats 0 as real, preserves edits, replaces, errors", () => {
    const spec = getSpec("runway-sandbox");
    const w = mountWidget(spec.html);
    expect(w.byId["content"]!.hidden).toBe(true);

    const res1 = spec.handleToolCall("open_runway_sandbox", {
      cash: 5000000,
      mrr: 0,
      monthlyBurn: 100000,
      growthPct: 0,
    });
    expect(res1.structuredContent?.isSample).toBe(false);
    expect(res1.structuredContent?.cash).toBe(5000000);
    expect(res1.structuredContent?.mrr).toBe(0);
    w.sendToolResult(res1 as unknown as Record<string, unknown>);

    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["n-cash"]!.value).toBe("5000000");
    expect(w.byId["s-cash"]!.value).toBe("5000000");
    expect(Number(w.byId["s-cash"]!.max)).toBeGreaterThanOrEqual(5000000);
    expect(w.byId["n-mrr"]!.value).toBe("0");
    expect(w.byId["v-cash"]!.textContent).toBe("$5.00M");
    expect(w.byId["k-run"]!.textContent).toBe("24+ mo");
    expect(w.byId["k-end"]!.textContent).toBe("$2.60M");
    expect(w.totalInnerHtmlWrites()).toBe(0);

    // Edit burn only -> cash stays 5,000,000
    w.byId["n-burn"]!.value = "250000";
    w.byId["n-burn"]!.dispatch("input");
    expect(w.byId["n-cash"]!.value).toBe("5000000");
    expect(w.byId["k-run"]!.textContent).toBe("20 mo");

    // Second result replaces first
    const res2 = spec.handleToolCall("open_runway_sandbox", {
      cash: 100000,
      mrr: 20000,
      monthlyBurn: 40000,
      growthPct: 5,
    });
    w.sendToolResult(res2 as unknown as Record<string, unknown>);
    expect(w.byId["n-cash"]!.value).toBe("100000");
    expect(w.byId["n-burn"]!.value).toBe("40000");

    // Empty -> sample badge visible
    const sampleRes = spec.handleToolCall("open_runway_sandbox", {});
    w.sendToolResult(sampleRes as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid -> error banner
    const errRes = spec.handleToolCall("open_runway_sandbox", { cash: -10 });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
    expect(w.byId["status"]!.textContent).toMatch(/Cash in the bank must be 0 or more/);
  });

  it("ab-calc: loads all 4 fields, preserves edits, replaces, labels sample & errors", () => {
    const spec = getSpec("ab-calc");
    const w = mountWidget(spec.html);
    expect(w.byId["content"]!.hidden).toBe(true);

    const res1 = spec.handleToolCall("open_ab_calc", {
      baselinePct: 5.5,
      mdePct: 20,
      dailyVisitors: 10000,
      confidence: 99,
    });
    w.sendToolResult(res1 as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["n-base"]!.value).toBe("5.5");
    expect(w.byId["n-mde"]!.value).toBe("20");
    expect(w.byId["n-traf"]!.value).toBe("10000");
    expect(w.byId["s-conf"]!.value).toBe("99");
    expect(w.byId["k-var"]!.textContent).toBe(
      Number(res1.structuredContent!.perVariant).toLocaleString()
    );

    // Edit confidence only -> others stay intact
    w.byId["s-conf"]!.value = "90";
    w.byId["s-conf"]!.dispatch("change");
    expect(w.byId["n-base"]!.value).toBe("5.5");
    expect(w.byId["n-mde"]!.value).toBe("20");
    expect(w.byId["n-traf"]!.value).toBe("10000");

    // Second result replaces first
    const res2 = spec.handleToolCall("open_ab_calc", {
      baselinePct: 2.0,
      mdePct: 10,
      dailyVisitors: 500,
      confidence: 95,
    });
    w.sendToolResult(res2 as unknown as Record<string, unknown>);
    expect(w.byId["n-base"]!.value).toBe("2");
    expect(w.byId["n-mde"]!.value).toBe("10");
    expect(w.byId["n-traf"]!.value).toBe("500");
    expect(w.byId["s-conf"]!.value).toBe("95");

    // Empty -> sample
    w.sendToolResult(spec.handleToolCall("open_ab_calc", {}) as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid -> error
    const errRes = spec.handleToolCall("open_ab_calc", { confidence: 77 });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
    expect(w.byId["status"]!.textContent).toMatch(/confidence/i);
  });

  it("utm-studio: populates form fields, handles #fragment & replaces existing utm_ params without duplicating, starts empty batch", () => {
    const spec = getSpec("utm-studio");
    const w = mountWidget(spec.html);
    expect(w.byId["content"]!.hidden).toBe(true);

    const res1 = spec.handleToolCall("utm_build", {
      url: "https://acme.example/pricing?utm_source=old&keep=1#plans",
      source: "hackernews",
      medium: "community",
      campaign: "winter_ship",
      content: "top_link",
    });
    const expectedUrl = String(res1.structuredContent!.builtUrl);
    expect(expectedUrl).toContain("keep=1");
    expect(expectedUrl).toContain("utm_source=hackernews");
    expect(expectedUrl).not.toContain("utm_source=old");
    expect(expectedUrl.indexOf("utm_source=hackernews")).toBeLessThan(expectedUrl.indexOf("#plans"));

    w.sendToolResult(res1 as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["url"]!.value).toBe("https://acme.example/pricing?utm_source=old&keep=1#plans");
    expect(w.byId["source"]!.value).toBe("hackernews");
    expect(w.byId["medium"]!.value).toBe("community");
    expect(w.byId["campaign"]!.value).toBe("winter_ship");
    expect(w.byId["utm-content"]!.value).toBe("top_link");
    expect(w.byId["active-url"]!.textContent).toBe(expectedUrl);
    expect(w.byId["batch-body"]!.children.length).toBe(0);
    expect(w.byId["batch-card"]!.hidden).toBe(true);

    // Editing source updates URL in place, keeping #plans and removing duplicate utm_source
    w.byId["source"]!.value = "reddit";
    w.byId["source"]!.dispatch("input");
    const edited = w.byId["active-url"]!.textContent;
    expect(edited).toContain("utm_source=reddit");
    expect(edited).not.toContain("utm_source=old");
    expect(edited).not.toContain("utm_source=hackernews");
    expect(edited.endsWith("#plans")).toBe(true);
    expect(w.byId["campaign"]!.value).toBe("winter_ship");

    // Empty -> sample with sample badge
    const sampleRes = spec.handleToolCall("utm_build", {});
    expect(sampleRes.structuredContent?.isSample).toBe(true);
    w.sendToolResult(sampleRes as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);
    expect(w.byId["batch-body"]!.children.length).toBe(3);

    // Invalid URL -> error
    const errRes = spec.handleToolCall("utm_build", { url: "javascript:alert(1)" });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
    expect(w.byId["banner"]!.textContent).toMatch(/http/i);
  });

  it("utm-studio: reports honest copy failure, supports execCommand fallback, and copies via Clipboard API", async () => {
    const spec = getSpec("utm-studio");
    const sample = spec.handleToolCall("utm_build", {}) as unknown as Record<string, unknown>;
    const flush = () => new Promise((r) => setTimeout(r, 0));

    // 1. Both clipboard API and execCommand fail -> honest message
    const wFail = mountWidget(spec.html, {
      navigator: { clipboard: { writeText: async () => { throw new Error("blocked"); } } },
      execCommand: () => false,
    });
    wFail.sendToolResult(sample);
    wFail.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(wFail.byId["status"]!.textContent).toBe(
      "Could not copy automatically — select the text above and copy it."
    );
    wFail.byId["csv-btn"]!.dispatch("click");
    await flush();
    expect(wFail.byId["status"]!.textContent).toBe(
      "Could not copy automatically — select the text above and copy it."
    );

    // 2. Clipboard API rejects -> execCommand fallback succeeds
    let fallbackCalled = false;
    const wFallback = mountWidget(spec.html, {
      navigator: { clipboard: { writeText: async () => { throw new Error("blocked"); } } },
      execCommand: (cmd: string) => {
        fallbackCalled = cmd === "copy";
        return true;
      },
    });
    wFallback.sendToolResult(sample);
    wFallback.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(fallbackCalled).toBe(true);
    expect(wFallback.byId["status"]!.textContent).toBe("Copied tracking URL.");

    // 3. Clipboard API succeeds
    const written: string[] = [];
    const wOk = mountWidget(spec.html, {
      navigator: {
        clipboard: {
          writeText: async (text: string) => {
            written.push(text);
          },
        },
      },
    });
    wOk.sendToolResult(sample);
    wOk.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(wOk.byId["status"]!.textContent).toBe("Copied tracking URL.");
    wOk.byId["csv-btn"]!.dispatch("click");
    await flush();
    expect(wOk.byId["status"]!.textContent).toBe("Copied 3 rows as CSV.");
    expect(written.length).toBe(2);
    expect(written[1]).toContain("source,medium,campaign,url");
  });

  it("copy-diff: renders custom drafts safely with zero innerHTML, preserves edits, replaces, labels sample & errors", () => {
    const spec = getSpec("copy-diff");
    const w = mountWidget(spec.html);
    expect(w.byId["content"]!.hidden).toBe(true);

    const res1 = spec.handleToolCall("open_copy_diff", {
      variantA: `Old headline ${XSS_PAYLOAD}`,
      variantB: "Ship faster with clean diffs.",
    });
    w.sendToolResult(res1 as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["txt-a"]!.value).toBe(`Old headline ${XSS_PAYLOAD}`);
    expect(w.byId["txt-b"]!.value).toBe("Ship faster with clean diffs.");
    expect(w.byId["diff-a"]!.textContent).toBe(`Old headline ${XSS_PAYLOAD}`);
    expect(w.byId["diff-b"]!.textContent).toBe("Ship faster with clean diffs.");
    expect(w.totalInnerHtmlWrites()).toBe(0);

    // Edit B only -> A stays intact
    w.byId["txt-b"]!.value = "Clear headline.";
    w.byId["txt-b"]!.dispatch("input");
    expect(w.byId["txt-a"]!.value).toBe(`Old headline ${XSS_PAYLOAD}`);

    // Second result replaces first
    w.sendToolResult(
      spec.handleToolCall("open_copy_diff", {
        variantA: "Alpha copy.",
        variantB: "Beta copy.",
      }) as unknown as Record<string, unknown>
    );
    expect(w.byId["txt-a"]!.value).toBe("Alpha copy.");
    expect(w.byId["txt-b"]!.value).toBe("Beta copy.");

    // Empty -> sample
    w.sendToolResult(spec.handleToolCall("open_copy_diff", {}) as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid -> error
    const errRes = spec.handleToolCall("open_copy_diff", { variantA: 123 });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
  });

  it.each([
    ["always then never.", "never then always.", true],
    ["I am very very ready.", "I am very ready.", false],
    ["Wait.\nGo!", "wait?\nGo!", true],
    ["First\nSecond", "First Second", true],
  ])("copy-diff: preserves both drafts and shows changes from %j to %j", (variantA, variantB, hasInsertion) => {
    const spec = getSpec("copy-diff");
    const w = mountWidget(spec.html);
    w.sendToolResult(spec.handleToolCall("open_copy_diff", { variantA, variantB }) as unknown as Record<string, unknown>);
    expect(w.byId["diff-a"]!.textContent).toBe(variantA);
    expect(w.byId["diff-b"]!.textContent).toBe(variantB);
    expect(w.byId["diff-a"]!.children.some(({ tagName }) => tagName === "DEL")).toBe(true);
    expect(w.byId["diff-b"]!.children.some(({ tagName }) => tagName === "INS")).toBe(hasInsertion);

    w.byId["txt-b"]!.value = variantA;
    w.byId["txt-b"]!.dispatch("input");
    expect(w.byId["diff-summary"]!.textContent).toBe("No changes.");
    expect(w.byId["diff-a"]!.children.every(({ tagName }) => tagName === "#TEXT")).toBe(true);
  });

  it("copy-diff: copies the edited draft and explains what to do if the clipboard is blocked", async () => {
    const spec = getSpec("copy-diff");
    const clipboard = { text: "", blocked: false };
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const w = mountWidget(spec.html, {
      navigator: {
        clipboard: {
          writeText: async (text: string) => {
            if (clipboard.blocked) throw new Error("blocked");
            clipboard.text = text;
          },
        },
      },
    });
    w.sendToolResult(spec.handleToolCall("open_copy_diff", {}) as unknown as Record<string, unknown>);
    w.byId["txt-b"]!.value = "Edited draft.\nSecond line.";
    w.byId["txt-b"]!.dispatch("input");
    w.byId["copy-draft"]!.dispatch("click");
    await flush();
    expect(clipboard.text).toBe("Edited draft.\nSecond line.");
    expect(w.byId["copy-status"]!.textContent).toBe("Revised draft copied.");

    clipboard.blocked = true;
    w.byId["copy-draft"]!.dispatch("click");
    await flush();
    expect(w.byId["copy-status"]!.textContent).toContain("Select the text in the revised draft");
  });

  it("contrast-lab: loads custom hex colors, expands 3-digit hex, rejects invalid colors, labels sample", () => {
    const spec = getSpec("contrast-lab");
    const w = mountWidget(spec.html);
    expect(w.byId["content"]!.hidden).toBe(true);

    const res1 = spec.handleToolCall("open_contrast_lab", {
      foreground: "#000",
      background: "#ff0",
    });
    expect(res1.structuredContent?.foreground).toBe("#000000");
    expect(res1.structuredContent?.background).toBe("#ffff00");
    w.sendToolResult(res1 as unknown as Record<string, unknown>);
    expect(w.byId["fg-hex"]!.value).toBe("#000000");
    expect(w.byId["bg-hex"]!.value).toBe("#ffff00");
    expect(w.byId["ratio-val"]!.textContent).toBe(`${res1.structuredContent!.ratio}:1`);
    expect(w.totalInnerHtmlWrites()).toBe(0);

    // Edit foreground only -> background preserved
    w.byId["fg-hex"]!.value = "#333333";
    w.byId["fg-hex"]!.dispatch("input");
    expect(w.byId["bg-hex"]!.value).toBe("#ffff00");

    // Empty -> sample
    w.sendToolResult(spec.handleToolCall("open_contrast_lab", {}) as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid color -> error
    const errRes = spec.handleToolCall("open_contrast_lab", {
      foreground: "red; background:url(evil)",
    });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
  });

  it("bill-split: computes penny-accurate shares, escapes XSS, copies with fallback, labels sample & errors", async () => {
    const spec = getSpec("bill-split");
    const clipboard = { text: "", blocked: false };
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const w = mountWidget(spec.html, {
      navigator: {
        clipboard: {
          writeText: async (text: string) => {
            if (clipboard.blocked) throw new Error("blocked");
            clipboard.text = text;
          },
        },
      },
    });
    expect(w.byId["content"]!.hidden).toBe(true);

    // Three-way $10 split with flat tax & tip: sum always equals grand total to the penny
    const shortXss = "Asha <b>x</b>";
    const customRes = spec.handleToolCall("open_bill_split", {
      title: `Dinner ${XSS_PAYLOAD}`,
      currency: "£",
      people: [shortXss, "Ben", "Chloe"],
      items: [{ name: "Shared platter", price: 10, sharedBy: [shortXss, "Ben", "Chloe"] }],
      taxMode: "flat",
      taxValue: 2.5,
      tipPercent: 20,
      discount: 1,
    });
    expect(customRes.structuredContent?.isSample).toBe(false);
    const result = customRes.structuredContent?.result as {
      grandTotalCents: number;
      sharesSumCents: number;
      shares: Array<{ totalCents: number }>;
    };
    expect(result.grandTotalCents).toBe(1330);
    expect(result.sharesSumCents).toBe(1330);
    expect(result.shares.map((s) => s.totalCents)).toEqual([444, 443, 443]);

    w.sendToolResult(customRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);
    expect(w.totalInnerHtmlWrites()).toBe(0);
    expect(w.byId["bill-title"]!.textContent).toContain(XSS_PAYLOAD);
    expect(w.byId["grand-total"]!.textContent).toBe("£13.30");
    expect(w.byId["shares-list"]!.textContent).toContain(shortXss);
    expect(w.byId["shares-list"]!.textContent).toContain("£4.44");

    // Copy works and falls back cleanly when blocked
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(clipboard.text).toContain("£13.30");
    expect(w.byId["copy-status"]!.textContent).toContain("copied");
    expect(w.byId["summary-box"]!.hidden).toBe(true);

    clipboard.blocked = true;
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(w.byId["summary-box"]!.hidden).toBe(false);
    expect(w.byId["summary-box"]!.value).toContain("£4.44");

    // Empty -> sample badge
    w.sendToolResult(spec.handleToolCall("open_bill_split", {}) as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid -> error banner
    const errRes = spec.handleToolCall("open_bill_split", { people: "not-an-array" });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
  });

  it("meeting-time-finder: handles half-hour offsets, +1 day rollover, XSS-safe labels, copy fallback, sample & errors", async () => {
    const spec = getSpec("meeting-time-finder");
    const clipboard = { text: "", blocked: false };
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const w = mountWidget(spec.html, {
      navigator: {
        clipboard: {
          writeText: async (text: string) => {
            if (clipboard.blocked) throw new Error("blocked");
            clipboard.text = text;
          },
        },
      },
    });
    expect(w.byId["content"]!.hidden).toBe(true);

    const customRes = spec.handleToolCall("open_meeting_time_finder", {
      cities: ["San Francisco", "London", "Australia/Adelaide"],
      date: "2027-03-17",
      durationMinutes: 60,
      preset: "personal",
      startMinutes: 1020,
    });
    expect(customRes.structuredContent?.isSample).toBe(false);
    const scText = JSON.stringify(customRes.structuredContent);
    expect(scText).toContain("UTC+10:30");
    expect(scText).toContain("+1 day");

    w.sendToolResult(customRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);
    expect(w.totalInnerHtmlWrites()).toBe(0);
    expect(w.byId["cities-list"]!.textContent).toContain("Adelaide");
    expect(w.byId["cities-list"]!.textContent).toContain("+1 day");

    // Copy invite line and fallback when blocked
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(clipboard.text).toContain("Meeting ·");
    expect(w.byId["copy-status"]!.textContent).toContain("copied");
    expect(w.byId["invite-box"]!.hidden).toBe(true);

    clipboard.blocked = true;
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(w.byId["invite-box"]!.hidden).toBe(false);
    expect(w.byId["invite-box"]!.value).toContain("Adelaide");

    // Empty -> sample badge
    w.sendToolResult(spec.handleToolCall("open_meeting_time_finder", {}) as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid -> error banner
    const errRes = spec.handleToolCall("open_meeting_time_finder", { cities: "not-an-array" });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
  });

  it("budget-splitter: calculates leftover/shortfall/goal ETA, escapes XSS, copies with fallback, labels sample & errors", async () => {
    const spec = getSpec("budget-splitter");
    const clipboard = { text: "", blocked: false };
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const w = mountWidget(spec.html, {
      navigator: {
        clipboard: {
          writeText: async (text: string) => {
            if (clipboard.blocked) throw new Error("blocked");
            clipboard.text = text;
          },
        },
      },
    });
    expect(w.byId["content"]!.hidden).toBe(true);

    const customRes = spec.handleToolCall("open_budget_splitter", {
      title: `Household ${XSS_PAYLOAD}`,
      currency: "$",
      income: 4800,
      categories: [
        { name: `Rent ${XSS_PAYLOAD}`, bucket: "essentials", amount: 1500 },
        { name: "Groceries", bucket: "essentials", amount: 900 },
        { name: "Fun", bucket: "personal", amount: 1100 },
        { name: "Savings", bucket: "savings", amount: 700 },
      ],
      goalLabel: "Emergency cushion",
      goalAmount: 6000,
    });
    expect(customRes.structuredContent?.isSample).toBe(false);
    expect(customRes.structuredContent?.leftover).toBe(600);
    expect((customRes.structuredContent?.goal as { monthsToGoal: number }).monthsToGoal).toBe(10);

    w.sendToolResult(customRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);
    expect(w.totalInnerHtmlWrites()).toBe(0);
    expect(w.byId["board-title"]!.textContent).toContain(XSS_PAYLOAD);
    expect(w.byId["hero-amount"]!.textContent).toContain("$600");
    expect(w.byId["goal-eta"]!.textContent).toContain("10 months");

    // Copy summary and fallback when blocked
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(clipboard.text).toContain("$600");
    expect(w.byId["summary-box"]!.hidden).toBe(true);

    clipboard.blocked = true;
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(w.byId["summary-box"]!.hidden).toBe(false);
    expect(w.byId["summary-box"]!.value).toContain("Emergency cushion");

    // Shortfall case
    const shortRes = spec.handleToolCall("open_budget_splitter", {
      title: "Tight",
      currency: "£",
      income: 2800,
      categories: [
        { name: "Rent", bucket: "essentials", amount: 2000 },
        { name: "Fun", bucket: "personal", amount: 1000 },
      ],
    });
    expect(shortRes.structuredContent?.shortfall).toBe(200);

    // Empty -> sample badge
    w.sendToolResult(spec.handleToolCall("open_budget_splitter", {}) as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid -> error banner
    const errRes = spec.handleToolCall("open_budget_splitter", { income: -100, categories: "bad" });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
  });

  it("loan-payoff: computes payoff savings, warns when payment is below interest, copies with fallback, labels sample & errors", async () => {
    const spec = getSpec("loan-payoff");
    const clipboard = { text: "", blocked: false };
    const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const w = mountWidget(spec.html, {
      navigator: {
        clipboard: {
          writeText: async (text: string) => {
            if (clipboard.blocked) throw new Error("blocked");
            clipboard.text = text;
          },
        },
      },
    });
    expect(w.byId["content"]!.hidden).toBe(true);

    const customRes = spec.handleToolCall("open_loan_payoff", {
      balance: 25000,
      aprPct: 6.5,
      monthlyPayment: 490,
      extraMonthly: 150,
      lumpSum: 0,
      currency: "$",
    });
    expect(customRes.structuredContent?.monthsSaved).toBe(15);
    expect(customRes.structuredContent?.interestSaved).toBe(1174.86);

    w.sendToolResult(customRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(false);
    expect(w.byId["sample-badge"]!.hidden).toBe(true);
    expect(w.totalInnerHtmlWrites()).toBe(0);
    expect(w.byId["k-months"]!.textContent).toContain("15");
    expect(w.byId["payoff-warning"]!.hidden).toBe(true);

    // Below-interest warning
    const warnRes = spec.handleToolCall("open_loan_payoff", {
      balance: 20000,
      aprPct: 18,
      monthlyPayment: 200,
      extraMonthly: 0,
      lumpSum: 0,
      currency: "$",
    });
    w.sendToolResult(warnRes as unknown as Record<string, unknown>);
    expect(w.byId["payoff-warning"]!.hidden).toBe(false);
    expect(w.byId["payoff-warning"]!.textContent).toContain("$300.00");

    // Copy summary and fallback when blocked
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(clipboard.text).toContain("$20,000");
    expect(w.byId["summary-box"]!.hidden).toBe(true);

    clipboard.blocked = true;
    w.byId["copy-btn"]!.dispatch("click");
    await flush();
    expect(w.byId["summary-box"]!.hidden).toBe(false);
    expect(w.byId["summary-box"]!.value).toContain("18%");

    // Empty -> sample badge
    w.sendToolResult(spec.handleToolCall("open_loan_payoff", {}) as unknown as Record<string, unknown>);
    expect(w.byId["sample-badge"]!.hidden).toBe(false);

    // Invalid -> error banner
    const errRes = spec.handleToolCall("open_loan_payoff", { balance: -5000, aprPct: 6.5, monthlyPayment: 400 });
    expect(errRes.isError).toBe(true);
    w.sendToolResult(errRes as unknown as Record<string, unknown>);
    expect(w.byId["content"]!.hidden).toBe(true);
  });

});

describe("Bar shown when an app fills in missing details", () => {
  const cases: Array<[string, string, string, Record<string, unknown>, string]> = [
    ["ab-calc", "open_ab_calc", "status", { baselinePct: 4, dailyVisitors: 2000 },
      "We assumed a 12% lift and 95% confidence. Change them below."],
    ["ab-calc", "open_ab_calc", "status", { baselinePct: 4, mdePct: 10, dailyVisitors: 2000 },
      "We assumed 95% confidence. Change it below."],
    ["runway-sandbox", "open_runway_sandbox", "status", { cash: 100000 },
      "We assumed $18,000 starting monthly revenue, $42,000 monthly burn, and 10% monthly growth. Change them below."],
    ["contrast-lab", "open_contrast_lab", "status", { foreground: "#000000" },
      "We assumed #2563eb for the background. Change it below."],
    ["utm-studio", "utm_build", "banner", { source: "x" },
      "We used an example landing page because none was supplied. Change it below."],
    ["copy-diff", "open_copy_diff", "status", { variantA: "a".repeat(5001) },
      "Draft B is empty because none was supplied. Add it below. Draft A was too long, so only the first 5,000 characters are shown."],
    ["rice-matrix", "open_rice_matrix", "status",
      { items: [{ name: "One", reach: 5 }, { name: "Two", impact: 2 }] },
      "2 items were missing numbers, so we used impact 1, 50% confidence, 1 week of effort, and reach 0 where needed. Change them below."],
    ["rice-matrix", "open_rice_matrix", "status",
      { items: Array.from({ length: 26 }, (_, i) => ({ name: `Item ${i}`, reach: 1, impact: 1, confidence: 50, effort: 1 })) },
      "Only the first 25 of 26 items are shown."],
    ["decision-scorecard", "open_decision_scorecard", "status",
      {
        criteria: [{ name: "Cost" }, { name: "Quality", weight: 4 }],
        options: [{ name: "A", scores: [7] }, { name: "B", scores: [5, 8] }],
      },
      "We used importance 3/5 for missing weights and score 5/10 where missing. Change them below."],
    ["decision-scorecard", "open_decision_scorecard", "status",
      {
        criteria: [{ name: "C1", weight: 3 }, { name: "C2", weight: 4 }],
        options: Array.from({ length: 7 }, (_, i) => ({ name: `Choice ${i + 1}`, scores: [5, 6] })),
      },
      "Only the first 6 of 7 choices are shown."],
  ];

  it.each(cases)("%s uses plain words (%s, #%s, %j)", (slug, tool, barId, args, expected) => {
    const spec = getSpec(slug);
    const w = mountWidget(spec.html);
    const res = spec.handleToolCall(tool, args);
    w.sendToolResult(res as unknown as Record<string, unknown>);
    expect(w.byId[barId]!.textContent).toBe(expected);
    // The model still gets the exact field names.
    expect(res.structuredContent?.assumedDefaults).toBeDefined();
  });

  it("leaves the bar empty when everything was supplied", () => {
    const spec = getSpec("ab-calc");
    const w = mountWidget(spec.html);
    const res = spec.handleToolCall("open_ab_calc", {
      baselinePct: 4, mdePct: 10, dailyVisitors: 2000, confidence: 95,
    });
    w.sendToolResult(res as unknown as Record<string, unknown>);
    expect(w.byId["status"]!.textContent).toBe("");
  });
});
