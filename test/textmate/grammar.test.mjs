import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { after, describe, test } from "node:test";
import { FluentParser } from "@fluent/syntax";
import { createHighlighter } from "shiki";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

const grammar = JSON.parse(
  readFileSync(
    new URL("../../textmate/fluent.tmLanguage.json", import.meta.url),
    "utf8",
  ),
);
const parser = new FluentParser({ withSpans: true });
const highlighters = await Promise.all([
  createHighlighter({ langs: [grammar], themes: ["github-dark"] }),
  createHighlighter({
    langs: [grammar],
    themes: ["github-dark"],
    engine: createJavaScriptRegexEngine(),
  }),
]);
after(() => highlighters.forEach((highlighter) => highlighter.dispose()));

function tokenize(highlighter, source, lang = "fluent") {
  const lines = highlighter.codeToTokensBase(source, {
    lang,
    theme: "github-dark",
    includeExplanation: "scopeName",
  });
  assert.deepEqual(
    lines.map((line) => line.map((token) => token.content).join("")),
    source.split(/\r?\n/),
    "tokenization must preserve source text",
  );
  return lines.flatMap((line) =>
    line.flatMap((token) => {
      let start = token.offset;
      return token.explanation.map((explanation) => {
        const result = {
          start,
          end: start + explanation.content.length,
          content: explanation.content,
          scopes: explanation.scopes.map((scope) => scope.scopeName),
        };
        assert.equal(
          source.slice(result.start, result.end),
          result.content,
          "token offsets must refer to the original source",
        );
        start = result.end;
        return result;
      });
    }),
  );
}

function valid(highlighter, source) {
  assert.deepEqual(
    parser.parse(source).body.filter((entry) => entry.type === "Junk"),
    [],
    "the regression example must be valid Fluent",
  );
  const tokens = tokenize(highlighter, source);
  assert.deepEqual(
    tokens.filter(
      (token) =>
        token.content.trim() &&
        token.scopes.some((scope) => scope.startsWith("invalid.")),
    ),
    [],
    "valid Fluent must not be highlighted as invalid",
  );
  return tokens;
}

function scopeAt(source, tokens, text, expected, occurrence = 0) {
  let start = -1;
  for (let i = 0; i <= occurrence; i++) start = source.indexOf(text, start + 1);
  assert.notEqual(start, -1, `missing test text: ${text}`);
  const end = start + text.length;
  const actual = tokens.filter(
    (token) => token.end > start && token.start < end,
  );
  assert.ok(actual.length, `no tokens for ${text}`);
  for (const token of actual)
    assert.match(
      token.scopes.at(-1),
      expected,
      `${JSON.stringify(text)}: ${JSON.stringify(token)}`,
    );
}

for (const [index, highlighter] of highlighters.entries()) {
  describe(index === 0 ? "Oniguruma" : "JavaScript", () => {
    test("messages, comments, terms, attributes, references and text", () => {
      const source =
        "### Resource\n## Group\n# Greeting\n-brand = Aurora\nhello = Hello { $name } — { -brand } / { other.title }\n    .title = Title\n    Continued # text\n\n    A paragraph: $cash, NUMBER(3), [one], ->, 👩🏽‍💻 مرحبًا\nempty =\n    .label = Label";
      const tokens = valid(highlighter, source);
      for (const comment of ["### Resource", "## Group", "# Greeting"])
        scopeAt(source, tokens, comment, /^comment\./);
      for (const name of ["-brand =", "hello =", "empty ="])
        scopeAt(source, tokens, name, /^support\.class\.message-identifier\./);
      for (const [reference, occurrence] of [
        ["$name", 0],
        ["-brand", 1],
        ["other.title", 0],
      ])
        scopeAt(source, tokens, reference, /^variable\./, occurrence);
      scopeAt(source, tokens, ".title =", /^support\.class\.attribute-begin\./);
      scopeAt(source, tokens, ".label =", /^support\.class\.attribute-begin\./);
      scopeAt(
        source,
        tokens,
        "A paragraph: $cash, NUMBER(3), [one], ->, 👩🏽‍💻 مرحبًا",
        /^string\.fluent$/,
      );
    });

    test("calls tokenize nested expressions, named options and literal punctuation", () => {
      const source = String.raw`result = { NUMBER (NUMBER(-12.5), minimumFractionDigits : 2) } / { -brand(case_name: "long, verbose (text)", case-name: "Say \"hi\"") }`;
      const tokens = valid(highlighter, source);
      for (const occurrence of [0, 1])
        scopeAt(source, tokens, "NUMBER", /^support\.function\./, occurrence);
      for (const name of ["minimumFractionDigits", "case_name", "case-name"])
        scopeAt(
          source,
          tokens,
          name,
          /^support\.function\.named-argument\.name\./,
        );
      scopeAt(source, tokens, "-12.5", /^constant\.numeric\./);
      scopeAt(source, tokens, "2", /^constant\.numeric\./, 1);
      scopeAt(
        source,
        tokens,
        "long, verbose (text)",
        /^string\.placeable-string-content\./,
      );
      scopeAt(
        source,
        tokens,
        String.raw`Say \"hi\"`,
        /^(string\.placeable-string-content|constant\.character\.escape)\./,
      );
      scopeAt(source, tokens, "-brand", /^variable\./);
    });

    test("attributes start on a separate line, with or without indentation", () => {
      const source =
        "notice = Explain .title = as ordinary text.\n.title = { $name }\n    Continued\n    .label = Label\nonly =\n.aria-label = Label\nblock =\n{ $name }\nnext = Next";
      const tokens = valid(highlighter, source);
      scopeAt(
        source,
        tokens,
        "Explain .title = as ordinary text.",
        /^string\.fluent$/,
      );
      scopeAt(
        source,
        tokens,
        ".title =",
        /^support\.class\.attribute-begin\./,
        1,
      );
      scopeAt(source, tokens, ".label =", /^support\.class\.attribute-begin\./);
      scopeAt(
        source,
        tokens,
        ".aria-label =",
        /^support\.class\.attribute-begin\./,
      );
      scopeAt(source, tokens, "Continued", /^string\.fluent$/);
      scopeAt(
        source,
        tokens,
        "next =",
        /^support\.class\.message-identifier\./,
      );
    });

    test("selects support decimal and multiline keys and nested variant patterns", () => {
      const source =
        "choice = { $ratio ->\n    [-1.5] Negative { NUMBER($ratio) }\n    [ 2.0 ] Two\n   *[\n       other\n    ] { $gender ->\n        [female2] Her item\n       *[other] Their item\n    }\n}\nnext = Next";
      const tokens = valid(highlighter, source);
      for (const number of ["-1.5", "2.0"])
        scopeAt(source, tokens, number, /^constant\.numeric\./);
      for (const key of ["other", "female2"])
        scopeAt(
          source,
          tokens,
          key,
          /^variable\.other\.selector-item\.begin\./,
        );
      for (const text of ["Negative", "Two", "Her item", "Their item"])
        scopeAt(source, tokens, text, /^string\.selector/);
      scopeAt(source, tokens, "NUMBER", /^support\.function\./);
      scopeAt(
        source,
        tokens,
        "next =",
        /^support\.class\.message-identifier\./,
      );
    });

    test("unfinished expressions do not consume following entries or attributes", () => {
      for (const broken of [
        "broken = { $name",
        'broken = { "oops',
        "broken = { NUMBER($name",
        "broken = { $name ->\n   *[other] Oops",
        "broken = { $name ->\n   *[other",
        "broken = { { NUMBER($name",
      ]) {
        for (const comment of ["", "# Next message\n"]) {
          const source = `${broken}\n${comment}next = Hello { $user }`;
          const entries = parser.parse(source).body;
          assert.ok(entries.some((entry) => entry.type === "Junk"));
          assert.ok(
            entries.some(
              (entry) => entry.type === "Message" && entry.id.name === "next",
            ),
          );
          const tokens = tokenize(highlighter, source);
          if (comment) scopeAt(source, tokens, comment.trim(), /^comment\./);
          scopeAt(
            source,
            tokens,
            "next =",
            /^support\.class\.message-identifier\./,
          );
          scopeAt(source, tokens, "Hello", /^string\.fluent$/);
          scopeAt(source, tokens, "$user", /^variable\./);
        }
      }
      const source = "broken = { NUMBER($name\n    .title = Title\nnext = Next";
      const tokens = tokenize(highlighter, source);
      scopeAt(source, tokens, ".title =", /^support\.class\.attribute-begin\./);
      scopeAt(
        source,
        tokens,
        "next =",
        /^support\.class\.message-identifier\./,
      );
    });

    test("multiline calls preserve unindented arguments and ambiguous identifiers", () => {
      const source =
        'call = { CUSTOM\n(\nOTHER,\n$name,\nNUMBER(\n3\n),\noption_name\n:\n"a,b()"\n)\n}\nreference = { UPPERCASE\n}\nnext = Next';
      const tokens = valid(highlighter, source);
      for (const name of [
        "CUSTOM",
        "OTHER",
        "$name",
        "option_name",
        "UPPERCASE",
      ])
        scopeAt(source, tokens, name, /^variable\./);
      scopeAt(source, tokens, "3", /^constant\.numeric\./);
      scopeAt(source, tokens, "a,b()", /^string\.placeable-string-content\./);
      scopeAt(
        source,
        tokens,
        "next =",
        /^support\.class\.message-identifier\./,
      );
      assert.deepEqual(
        tokens
          .filter((token) =>
            /^support\.function\.placeable-function\.call\.end\./.test(
              token.scopes.at(-1),
            ),
          )
          .map((token) => token.content),
        [")", ")"],
      );
    });

    test("literal numbers, literal braces, empty comments and term attribute selectors", () => {
      const source =
        '#\n##\n###\n-brand = Aurora\n    .gender = feminine\nchoice = { -brand.gender ->\n    [feminine] She\n   *[other] They\n}\nliteral = { -12.5 } / { 42 } / { "{" } / { "}" }';
      const tokens = valid(highlighter, source);
      scopeAt(source, tokens, "-brand.gender", /^variable\./);
      for (const number of ["-12.5", "42"])
        scopeAt(source, tokens, number, /^constant\.numeric\./);
      scopeAt(source, tokens, "She", /^string\.selector/);
      scopeAt(source, tokens, "They", /^string\.selector/);
    });

    test("nested placeables keep all braces in expression scopes", () => {
      const source = "nested = { { { $name } } }";
      const tokens = valid(highlighter, source);
      scopeAt(source, tokens, "$name", /^variable\./);
      assert.deepEqual(
        tokens
          .filter((token) => /^keyword\.placeable\./.test(token.scopes.at(-1)))
          .map((token) => token.content),
        ["{", "{", "{", "}", "}", "}"],
      );
    });

    test("escaped quotes and literal punctuation stay inside strings", () => {
      const source = String.raw`literal = { "Say \"} hello, (world)\" \\ \u00A0 \U01F602" }`;
      const tokens = valid(highlighter, source);
      scopeAt(
        source,
        tokens,
        String.raw`\"} hello, (world)\"`,
        /^(string\.placeable-string-content|constant\.character\.escape)\./,
      );
      for (const escape of [
        String.raw`\"`,
        String.raw`\\`,
        String.raw`\u00A0`,
        String.raw`\U01F602`,
      ])
        scopeAt(source, tokens, escape, /^constant\.character\.escape\./);
      assert.deepEqual(
        tokens
          .filter((token) => /^keyword\.placeable\./.test(token.scopes.at(-1)))
          .map((token) => token.content),
        ["{", "}"],
      );
    });

    test("the ftl alias, CRLF and a missing final newline", () => {
      const source = "hello = Hello\r\n    { $name }\r\nnext = World";
      assert.deepEqual(
        tokenize(highlighter, source, "ftl"),
        valid(highlighter, source),
      );
    });
  });
}

const fixtures = new URL("../fixtures/", import.meta.url);
for (const name of readdirSync(fixtures, { recursive: true }).filter((name) =>
  name.endsWith(".ftl"),
)) {
  test(`corpus: ${name}`, () => {
    const source = readFileSync(new URL(name, fixtures), "utf8");
    const hasJunk = parser
      .parse(source)
      .body.some((entry) => entry.type === "Junk");
    const results = highlighters.map((highlighter) =>
      hasJunk ? tokenize(highlighter, source) : valid(highlighter, source),
    );
    if (!hasJunk)
      assert.deepEqual(
        results[0],
        results[1],
        "valid Fluent has identical scopes in both engines",
      );
  });
}
