import { div } from "gpui-kit";
import { h_flex, TextView, v_flex } from "gpui-base";

const strongColor = "#f48ca7";
const strong = /(?<![\\*])\*\*([^*\n]+)\*\*(?!\*)|(?<![\\_\p{L}\p{N}])__([^_\n]+)__(?![_\p{L}\p{N}])/gu;
const listItem = /^(?:([-+*])|(\d+[.)]))[ \t]+(.+)$/u;
const pieces = /[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+[ \t]*|\S[、。，！？：；）」』】》]*[ \t]*|[ \t]+/gu;

function nativeMarkdown(id, text) {
  return TextView.markdown(id, text).w_full().min_w(0).flex_none()
    .text_size(12.5).raw_html(false).scrollable(false).selectable(true);
}

function inlineRuns(text) {
  const runs = [];
  let end = 0;
  for (const match of text.matchAll(strong)) {
    runs.push({ text: text.slice(end, match.index), bold: false });
    runs.push({ text: match[1] ?? match[2], bold: true });
    end = match.index + match[0].length;
  }
  if (end === 0) return null;
  runs.push({ text: text.slice(end), bold: false });
  // Leave inline code, emphasis, links, raw tags and escapes to the native parser.
  return runs.some(({ text }) => /[`*_~\[\]<>\\]/u.test(text)) ? null : runs;
}

function flow(runs, t) {
  return h_flex().w_full().min_w(0).flex_wrap().items_baseline().text_size(12.5).line_height("19px")
    .children(runs.flatMap(({ text, bold }) => (text.match(pieces) ?? []).map((piece) =>
      div().flex_none().text_color(bold ? strongColor : t.foreground)
        .when(bold, (el) => el.font_bold()).child(piece))));
}

function formattedBlock(block, t) {
  const lines = block.split("\n");
  const markers = lines.map((line) => listItem.exec(line));
  if (markers.every(Boolean)) {
    const rows = markers.map((match) => ({ marker: match[2] ?? "•", body: match[3], runs: inlineRuns(match[3]) }));
    if (!rows.some(({ runs }) => runs) || rows.some(({ runs, body }) => !runs && /[`*_~\[\]<>\\]/u.test(body))) return null;
    return v_flex().w_full().gap(3).children(rows.map(({ marker, body, runs }) =>
      h_flex().w_full().min_w(0).gap(7).items_start()
        .child(div().flex_none().text_size(12.5).line_height("19px").text_color(t.dim).child(marker))
        .child(div().flex_1().min_w(0).child(flow(runs ?? [{ text: body, bold: false }], t)))));
  }

  if (markers.some(Boolean) || lines.some((line) => /^(?:\s|[#>|]|[-=_]{3,}\s*$)/u.test(line) || /  $/u.test(line))) return null;
  const runs = inlineRuns(lines.join(" "));
  return runs ? flow(runs, t) : null;
}

export function markdownView(id, text, t) {
  if (!text.match(strong)) return nativeMarkdown(id, text);
  const blocks = [];
  let buffer = [];
  let fence = null;
  for (const line of text.split("\n")) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (fence) {
      buffer.push(line);
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
    } else if (marker) {
      fence = marker[1];
      buffer.push(line);
    } else if (line.trim()) {
      buffer.push(line);
    } else if (buffer.length) {
      blocks.push(buffer.join("\n"));
      buffer = [];
    }
  }
  if (buffer.length) blocks.push(buffer.join("\n"));
  const rendered = blocks.map((block) => formattedBlock(block, t));
  if (!rendered.some(Boolean)) return nativeMarkdown(id, text);

  // Send adjacent unmodified blocks together so definitions and native Markdown
  // structure stay intact between colored paragraphs.
  const children = [];
  let unmodified = [];
  for (let index = 0; index < blocks.length; index++) {
    if (!rendered[index]) {
      unmodified.push(blocks[index]);
    } else {
      if (unmodified.length) children.push(nativeMarkdown(`${id}-native-${index}`, unmodified.join("\n\n")));
      unmodified = [];
      children.push(rendered[index]);
    }
  }
  if (unmodified.length) children.push(nativeMarkdown(`${id}-native-last`, unmodified.join("\n\n")));
  return v_flex().w_full().min_w(0).gap(9).children(children);
}
