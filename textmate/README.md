# Fluent TextMate grammar

`fluent.tmLanguage.json` is an editor-neutral Fluent grammar for Shiki and other TextMate consumers.
It registers `fluent` with the alias `ftl` and the scope name `source.ftl`.

## Use with Shiki

Load the JSON explicitly rather than selecting Shiki's bundled `fluent` grammar:

```js
import { readFile } from "node:fs/promises";
import { createHighlighter } from "shiki";

const grammar = JSON.parse(
  await readFile("textmate/fluent.tmLanguage.json", "utf8"),
);
const highlighter = await createHighlighter({
  langs: [grammar],
  themes: ["github-dark"],
});

const html = highlighter.codeToHtml("hello = Hello, { $name }!", {
  lang: "ftl",
  theme: "github-dark",
});
highlighter.dispose();
```

The path above is relative to a checkout's root.
The JSON is also included under `textmate/` in the existing `@outskirtslabs/tree-sitter-fluent` npm package's file list; no separately published TextMate package is required.
Import or read the JSON with the mechanism supported by your application.

The grammar works with Shiki's default Oniguruma engine and its JavaScript regex engine.
Do not also load the bundled Fluent grammar into the same highlighter: both use the same language ID and scope name.

## Scope behavior and limits

Message identifiers, attributes, references, function names, comments and placeable delimiters preserve useful upstream scopes.
Numbers use `constant.numeric.fluent`; escapes use `constant.character.escape.fluent`.
Variant patterns use `string.selector.content.fluent` rather than an extra per-variant string context. Function arguments are expressions, not strings.

Strings protect escaped quotes and literal punctuation.
Placeables and calls nest recursively.
Attributes only begin on separate lines, with optional indentation.
Variant keys support signed decimals and line breaks.
Unfinished expression contexts recover at following entry/comment or attribute declarations.

TextMate processes one line at a time.
When a function's `(` or a named argument's `:` appears on a later line, the name keeps its generic reference scope.
Arguments, literal values and nesting still receive their appropriate scopes.
This avoids guessing whether an uppercase identifier at the end of a line is a function or a message reference.

Highlighting is not validation: malformed input may receive ordinary scopes.
Use the Fluent parser or `ftl-lint` for syntax diagnostics.
Theme colors depend on the selected theme; tests check scopes, not particular colors.

## Development

From the repository root, with Node.js 20 or newer and pnpm:

```sh
pnpm install --ignore-scripts --frozen-lockfile
pnpm run test:textmate
```

`bb test:textmate` runs the same tests; `bb ci` includes them. The tests load this JSON, not Shiki's bundled grammar, and exercise both regex engines. Focused examples use the official Fluent parser to check validity. Existing immutable fixtures provide valid/malformed source-preservation coverage and valid-resource engine parity checks.

## Provenance

Derived from [`macabeus/vscode-fluent`](https://github.com/macabeus/vscode-fluent/blob/9f2a1c1f39175c1d4da46e5a14f1b11c6d466b63/syntaxes/fluent.tmLanguage.json), commit `9f2a1c1f39175c1d4da46e5a14f1b11c6d466b63`. This fork repairs escapes, nested expressions, call arguments, attributes, variants and recovery. It does not include the VS Code extension or its YAML build step.

The original work is copyright 2021 macabeus, under the MIT License. See [the preserved license](../licenses/vscode-fluent-MIT.txt) and [repository notices](../NOTICE.md).
