// DocIR.toDocx()：手写 OOXML 序列化 + jszip 打包
// 对应 docml-pipeline.md §6.1

import JSZip from 'jszip'
import type { Block, DocIR, InlineRun, ResolvedFont, ResolvedParagraph } from '../ir/types'
import { escapeXml } from './escape'

/**
 * 把 DocIR 导出为 .docx（Uint8Array）。
 * 手写 OOXML，不引 docx 框架；打包容器用 jszip。
 */
export async function toDocx(ir: DocIR): Promise<Uint8Array> {
  const zip = new JSZip()

  // [Content_Types].xml
  zip.file('[Content_Types].xml', CONTENT_TYPES)
  // 关系
  zip.file('_rels/.rels', ROOT_RELS)
  zip.folder('word')!.file('_rels/document.xml.rels', DOC_RELS)
  // 文档主体
  zip.file('word/document.xml', buildDocumentXml(ir))

  return zip.generateAsync({ type: 'uint8array' })
}

/** 生成 word/document.xml */
function buildDocumentXml(ir: DocIR): string {
  const bodyXml = ir.body.map(b => blockToXml(b, ir)).join('\n')

  // sectPr：页面设置
  const sectPr = buildSectPr(ir)

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
${bodyXml}
    ${sectPr}
  </w:body>
</w:document>`
}

/** Block → OOXML */
function blockToXml(block: Block, ir: DocIR): string {
  switch (block.kind) {
    case 'title':
    case 'center-title':
    case 'heading':
    case 'paragraph': {
      // 这些都渲染为 <w:p>
      const runs = block.kind === 'paragraph'
        ? block.runs.map(r => runToXml(r, block.resolvedStyle.font)).join('')
        : textRun(block.text, builtinFontFor(block, ir))
      const pPr = block.kind === 'paragraph'
        ? paragraphProps(block.resolvedStyle.paragraph)
        : ''
      return `    <w:p>${pPr}${runs}</w:p>`
    }
    case 'sign-off': {
      // 落款：单位行 + 日期行，右对齐
      const lines = [
        block.org,
        block.date,
      ].filter(Boolean) as string[]
      const runs = lines
        .map(t => textRun(t, { fontFamilyZh: '宋体', fontFamilyEn: 'Times New Roman', fontSize: 12, bold: false, italic: false, underline: false, strike: false, color: '#000000' }))
        .map(r => `<w:p><w:pPr><w:jc w:val="right"/></w:pPr>${r}</w:p>`)
        .join('\n    ')
      return `    ${runs}`
    }
    case 'group':
      // g 透明：子块依次输出
      return block.children.map(c => blockToXml(c, ir)).join('\n')
    case 'remark':
      // remark 不渲染
      return ''
  }
}

/** InlineRun → OOXML */
function runToXml(run: InlineRun, parentFont: ResolvedFont): string {
  switch (run.kind) {
    case 'text':
      return textRun(run.text, parentFont)
    case 'span':
      return textRun(run.text, run.resolvedStyle.font)
    case 'br':
      return `<w:r><w:br/></w:r>`
  }
}

/** 文本 run（含字体属性） */
function textRun(text: string, font: ResolvedFont): string {
  const rPr = fontProps(font)
  return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`
}

/** 字号：磅 → OOXML 半磅（sz 单位是半磅，12pt = 24） */
function fontProps(font: ResolvedFont): string {
  const parts: string[] = []
  parts.push(
    `<w:rPr><w:rFonts w:eastAsia="${font.fontFamilyZh}" w:ascii="${font.fontFamilyEn}" w:hAnsi="${font.fontFamilyEn}"/>`,
  )
  parts.push(`<w:sz w:val="${Math.round(font.fontSize * 2)}"/>`)
  parts.push(`<w:szCs w:val="${Math.round(font.fontSize * 2)}"/>`)
  if (font.bold) parts.push(`<w:b/>`)
  if (font.italic) parts.push(`<w:i/>`)
  if (font.underline) parts.push(`<w:u w:val="single"/>`)
  if (font.strike) parts.push(`<w:strike/>`)
  parts.push(`<w:color w:val="${font.color.replace('#', '').toUpperCase()}"/>`)
  parts.push(`</w:rPr>`)
  return parts.join('')
}

/** 段落属性 */
function paragraphProps(p: ResolvedParagraph): string {
  const parts: string[] = ['<w:pPr>']
  parts.push(`<w:jc w:val="${p.textAlign}"/>`)
  // 缩进：首行/悬挂（twips，1 磅 = 20 twips）
  if (p.textIndent !== 0 || p.hangingIndent !== 0) {
    const indParts: string[] = []
    if (p.textIndent > 0) indParts.push(`w:firstLine="${Math.round(p.textIndent * 20)}"`)
    if (p.hangingIndent > 0) indParts.push(`w:hanging="${Math.round(p.hangingIndent * 20)}"`)
    parts.push(`<w:ind ${indParts.join(' ')}/>`)
  }
  // 行距 + 段前段后（twips，1 磅 = 20 twips）
  const ls = p.lineSpacing
  const spacingAttrs: string[] = []
  if (ls.rule === 'multy') {
    spacingAttrs.push(`w:line="${Math.round(ls.value * 240)}"`, 'w:lineRule="auto"')
  } else if (ls.rule === 'exact') {
    spacingAttrs.push(`w:line="${Math.round(ls.value * 20)}"`, 'w:lineRule="exact"')
  } else {
    spacingAttrs.push(`w:line="${Math.round(ls.value * 20)}"`, 'w:lineRule="atLeast"')
  }
  if (p.marginTop !== 0) spacingAttrs.push(`w:before="${Math.round(p.marginTop * 20)}"`)
  if (p.marginBottom !== 0) spacingAttrs.push(`w:after="${Math.round(p.marginBottom * 20)}"`)
  parts.push(`<w:spacing ${spacingAttrs.join(' ')}/>`)
  parts.push('</w:pPr>')
  return parts.join('')
}

/** 节属性（页面设置） */
function buildSectPr(ir: DocIR): string {
  const { pageLayout } = ir
  // A4 纸张尺寸（twips）：宽 11906，高 16838
  const sizeMap: Record<string, [number, number]> = {
    A4: [11906, 16838],
    A3: [16838, 23811],
  }
  const [w0, h0] = sizeMap[pageLayout.size] ?? sizeMap.A4
  const [pw, ph] = pageLayout.orientation === 'landscape' ? [h0, w0] : [w0, h0]
  const m = pageLayout.margin
  return `<w:sectPr>
      <w:pgSz w:w="${pw}" w:h="${ph}"/>
      <w:pgMar w:top="${Math.round(m.top * 20)}" w:right="${Math.round(m.right * 20)}" w:bottom="${Math.round(m.bottom * 20)}" w:left="${Math.round(m.left * 20)}" w:header="720" w:footer="720" w:gutter="0"/>
    </w:sectPr>`
}

/** 标题类临时字体（简化：v0.1 用默认，样式合并后应取 resolvedStyle） */
function builtinFontFor(_block: Block, _ir: DocIR): ResolvedFont {
  return { fontFamilyZh: '宋体', fontFamilyEn: 'Times New Roman', fontSize: 12, bold: false, italic: false, underline: false, strike: false, color: '#000000' }
}

// ---------- 固定的 OOXML 模板片段 ----------

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`

const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`
