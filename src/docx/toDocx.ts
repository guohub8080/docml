// DocIR.toDocx()：用 docx 库（dolanmiu/docx）序列化为 .docx
// DocIR → docx 库 API → Packer.toBuffer()

import {
  AlignmentType,
  Document,
  Footer,
  Header,
  PageNumber,
  Packer,
  Paragraph,
  TextRun,
  type ISectionOptions,
} from 'docx'
import type {
  Block,
  DocIR,
  InlineRun,
  ResolvedFont,
  ResolvedParagraph,
  ResolvedStyle,
} from '../ir/types'

/** 磅 → docx 的半磅字号 */
function halfPts(pt: number): number {
  return Math.round(pt * 2)
}

/** 磅 → twips（1 磅 = 20 twips） */
function ptsToTwips(pt: number): number {
  return Math.round(pt * 20)
}

/** ResolvedFont → docx TextRun 的字体参数 */
function fontToRunProps(font: ResolvedFont) {
  return {
    font: {
      ascii: font.fontFamilyEn,
      hAnsi: font.fontFamilyEn,
      eastAsia: font.fontFamilyZh,
    },
    size: halfPts(font.fontSize),
    bold: font.bold,
    italics: font.italic,
    underline: font.underline ? {} : undefined,
    strike: font.strike,
    color: font.color.replace('#', ''),
  }
}

/** 把段落的 textAlign 映射到 docx AlignmentType */
function alignToType(align: ResolvedParagraph['textAlign']): (typeof AlignmentType)[keyof typeof AlignmentType] {
  switch (align) {
    case 'left':
      return AlignmentType.LEFT
    case 'center':
      return AlignmentType.CENTER
    case 'right':
      return AlignmentType.RIGHT
    default:
      return AlignmentType.JUSTIFIED
  }
}

/** 行距 rule → docx LineRuleType */
function lineSpacingToDocx(p: ResolvedParagraph) {
  const ls = p.lineSpacing
  const out: { line: number; lineRule: 'exact' | 'auto'; before?: number; after?: number } = {
    line: 0,
    lineRule: 'auto',
  }
  if (ls.rule === 'multiple') {
    // 多倍行距：line 单位是 1/240（240 = 单倍）
    out.line = Math.round(ls.value * 240)
    out.lineRule = 'auto'
  } else {
    // 固定行距：twips
    out.line = ptsToTwips(ls.value)
    out.lineRule = 'exact'
  }
  if (p.marginTop !== 0) out.before = ptsToTwips(p.marginTop)
  if (p.marginBottom !== 0) out.after = ptsToTwips(p.marginBottom)
  return out
}

/** 缩进 → docx indent（twips） */
function indentToDocx(p: ResolvedParagraph) {
  const ind: { firstLine?: number; hanging?: number } = {}
  if (p.textIndent > 0) ind.firstLine = ptsToTwips(p.textIndent)
  if (p.hangingIndent > 0) ind.hanging = ptsToTwips(p.hangingIndent)
  return Object.keys(ind).length > 0 ? ind : undefined
}

/** 把 InlineRun[] 翻译成 docx TextRun[] */
function runsToTextRuns(runs: InlineRun[], parentFont: ResolvedFont): TextRun[] {
  const out: TextRun[] = []
  for (const run of runs) {
    switch (run.kind) {
      case 'text':
        out.push(new TextRun({ text: run.text, ...fontToRunProps(parentFont) }))
        break
      case 'span':
        out.push(new TextRun({ text: run.text, ...fontToRunProps(run.resolvedStyle.font) }))
        break
      case 'br':
        // docx 库用 TextRun 的 break 或单独的 break；这里用带 break 的空 run
        out.push(new TextRun({ text: '', break: 1 }))
        break
    }
  }
  return out
}

/** 一个带样式的段落（用于 title/heading/带 resolvedStyle 的段落） */
function styledParagraph(text: string, style: ResolvedStyle): Paragraph {
  return new Paragraph({
    alignment: alignToType(style.paragraph.textAlign),
    spacing: lineSpacingToDocx(style.paragraph),
    indent: indentToDocx(style.paragraph),
    children: [new TextRun({ text, ...fontToRunProps(style.font) })],
  })
}

/** Block[] → Paragraph[] */
function blocksToParagraphs(blocks: Block[], ir: DocIR): Paragraph[] {
  const out: Paragraph[] = []
  for (const block of blocks) {
    switch (block.kind) {
      case 'title':
      case 'center-title': {
        // 主标题：居中、二号（用内置默认，v0.1 简化）
        out.push(styledParagraph(block.text, defaultTitleStyle()))
        break
      }
      case 'subtitle': {
        // 副标题：楷体、居中
        out.push(styledParagraph(block.text, defaultSubtitleStyle()))
        break
      }
      case 'heading': {
        out.push(styledParagraph(block.text, defaultHeadingStyle(block.level)))
        break
      }
      case 'paragraph': {
        out.push(
          new Paragraph({
            alignment: alignToType(block.resolvedStyle.paragraph.textAlign),
            spacing: lineSpacingToDocx(block.resolvedStyle.paragraph),
            indent: indentToDocx(block.resolvedStyle.paragraph),
            children: runsToTextRuns(block.runs, block.resolvedStyle.font),
          }),
        )
        break
      }
      case 'group': {
        // g 透明：子块直接展开
        out.push(...blocksToParagraphs(block.children, ir))
        break
      }
      case 'sign-off': {
        // 落款：单位行 + 日期行，右对齐
        const font: ResolvedFont = {
          fontFamilyZh: '宋体',
          fontFamilyEn: 'Times New Roman',
          fontSize: 12,
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          color: '#000000',
        }
        if (block.org) {
          out.push(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({ text: block.org, ...fontToRunProps(font) })],
            }),
          )
        }
        if (block.date) {
          out.push(
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [new TextRun({ text: block.date, ...fontToRunProps(font) })],
            }),
          )
        }
        break
      }
      case 'remark':
        // remark 不渲染
        break
    }
  }
  return out
}

// ---------- 页面设置 ----------

const PAPER_SIZE_TWIPS: Record<string, { width: number; height: number }> = {
  A4: { width: 11906, height: 16838 },
  A3: { width: 16838, height: 23811 },
}

function buildSection(ir: DocIR): ISectionOptions {
  const { pageLayout } = ir
  const size = PAPER_SIZE_TWIPS[pageLayout.size] ?? PAPER_SIZE_TWIPS.A4
  const dims =
    pageLayout.orientation === 'landscape'
      ? { width: size.height, height: size.width }
      : { width: size.width, height: size.height }
  const m = pageLayout.margin

  // 页码：先算好 header/footer，再一次性构造 section（属性只读，不能事后赋值）
  const pn = pageLayout.pageNumber
  let finalHeaders: ISectionOptions['headers']
  let finalFooters: ISectionOptions['footers']

  if (pn?.show) {
    const pageNumPara = new Paragraph({
      alignment:
        pn.align === 'left'
          ? AlignmentType.LEFT
          : pn.align === 'right'
            ? AlignmentType.RIGHT
            : AlignmentType.CENTER,
      children: [
        new TextRun({
          children: [PageNumber.CURRENT],
          ...(pn.font ? fontToRunProps(pn.font) : {}),
        }),
      ],
    })
    if (pn.position === 'bottom') {
      finalFooters = { default: new Footer({ children: [pageNumPara] }) }
    } else {
      finalHeaders = { default: new Header({ children: [pageNumPara] }) }
    }
  }

  return {
    properties: {
      page: {
        size: { width: dims.width, height: dims.height },
        margin: {
          top: ptsToTwips(m.top),
          right: ptsToTwips(m.right),
          bottom: ptsToTwips(m.bottom),
          left: ptsToTwips(m.left),
        },
      },
    },
    children: blocksToParagraphs(ir.body, ir),
    headers: finalHeaders,
    footers: finalFooters,
  }
}

// ---------- 主入口 ----------

export async function toDocx(ir: DocIR): Promise<Uint8Array> {
  const doc = new Document({
    sections: [buildSection(ir)],
  })
  const buffer = await Packer.toBuffer(doc)
  return new Uint8Array(buffer)
}

// ---------- 标题/heading 的样式（v0.1 简化：内置默认） ----------
// TODO: 后续应从 s3 的 resolvedStyle 取，而非这里硬编码

function defaultTitleStyle(): ResolvedStyle {
  return {
    font: {
      fontFamilyZh: '方正小标宋简体',
      fontFamilyEn: 'Times New Roman',
      fontSize: 22, // 二号
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      color: '#000000',
    },
    paragraph: {
      textAlign: 'center',
      textIndent: 0,
      hangingIndent: 0,
      lineSpacing: { rule: 'multiple', value: 1.5 },
      marginTop: 0,
      marginBottom: 0,
    },
  }
}

function defaultSubtitleStyle(): ResolvedStyle {
  // 副标题：楷体、三号、居中
  return {
    font: {
      fontFamilyZh: '楷体',
      fontFamilyEn: 'Times New Roman',
      fontSize: 16, // 三号
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      color: '#000000',
    },
    paragraph: {
      textAlign: 'center',
      textIndent: 0,
      hangingIndent: 0,
      lineSpacing: { rule: 'multiple', value: 1.5 },
      marginTop: 0,
      marginBottom: 0,
    },
  }
}

function defaultHeadingStyle(level: 1 | 2 | 3 | 4): ResolvedStyle {
  // h1 黑体三号、h2 楷体三号、h3 仿宋三号加粗、h4 仿宋三号
  const fontMap: Record<number, { zh: string; bold: boolean }> = {
    1: { zh: '黑体', bold: false },
    2: { zh: '楷体', bold: false },
    3: { zh: '仿宋', bold: true },
    4: { zh: '仿宋', bold: false },
  }
  const f = fontMap[level]
  return {
    font: {
      fontFamilyZh: f.zh,
      fontFamilyEn: 'Times New Roman',
      fontSize: 16, // 三号
      bold: f.bold,
      italic: false,
      underline: false,
      strike: false,
      color: '#000000',
    },
    paragraph: {
      textAlign: 'left',
      textIndent: 0,
      hangingIndent: 0,
      lineSpacing: { rule: 'multiple', value: 1.5 },
      marginTop: 0,
      marginBottom: 0,
    },
  }
}
