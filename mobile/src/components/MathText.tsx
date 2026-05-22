import React, { useMemo } from 'react'
import { View, StyleSheet, Modal, TouchableOpacity, Platform } from 'react-native'
import { Text, IconButton } from 'react-native-paper'
import WebView from 'react-native-webview'

interface Props {
  text: string
  fontSize?: number
  lineH?: number
  color?: string
  backgroundColor?: string
}

const KATEX_CSS_CDN = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css'
const KATEX_JS_CDN = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js'

// Greek letters and common symbols → Unicode
const LATEX_SYMBOLS: Record<string, string> = {
  // Greek
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ',
  upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Alpha: 'Α', Beta: 'Β', Gamma: 'Γ', Delta: 'Δ', Epsilon: 'Ε', Zeta: 'Ζ',
  Eta: 'Η', Theta: 'Θ', Iota: 'Ι', Kappa: 'Κ', Lambda: 'Λ', Mu: 'Μ',
  Nu: 'Ν', Xi: 'Ξ', Omicron: 'Ο', Pi: 'Π', Rho: 'Ρ', Sigma: 'Σ', Tau: 'Τ',
  Upsilon: 'Υ', Phi: 'Φ', Chi: 'Χ', Psi: 'Ψ', Omega: 'Ω',
  // Operators / relations
  pm: '±', times: '×', div: '÷', cdot: '·', ast: '∗', star: '★',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈',
  equiv: '≡', sim: '∼', propto: '∝', infty: '∞', partial: '∂', nabla: '∇',
  forall: '∀', exists: '∃', emptyset: '∅', in: '∈', notin: '∉', subset: '⊂',
  supset: '⊃', subseteq: '⊆', supseteq: '⊇', cap: '∩', cup: '∪',
  setminus: '\\', backslash: '\\', wedge: '∧', vee: '∨', neg: '¬',
  // Arrows
  to: '→', rightarrow: '→', leftarrow: '←', Leftarrow: '⇐',Rightarrow: '⇒',
 Leftrightarrow: '⇔', mapsto: '↦', longrightarrow: '→',
  // Misc
  sqrt: '√', deg: '°', angle: '∠', perp: '⊥', parallel: '∥',
  // Sums / integrals
  sum: 'Σ', prod: 'Π', int: '∫', iint: '∬', iiint: '∭', oint: '∮',
  // Dots
  cdots: '⋯', ldots: '…', vdots: '⋮', ddots: '⋱',
  // Accents (best-effort)
  bar: '¯', overline: '¯', hat: '^', tilde: '∼', dot: '˙', ddot: '¨',
  vec: '→',
}

// Simple superscript digits
const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵',
  '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', 'n': 'ⁿ',
  'i': 'ⁱ',
}

// Simple subscript digits
const SUBSCRIPT: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅',
  '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
}

/**
 * Convert a simple LaTeX expression to human-readable Unicode text.
 * This is a best-effort conversion; complex nested structures fall back gracefully.
 */
function latexToReadable(latex: string): string {
  let s = latex.trim()

  // --- 1. Replace common commands ---
  // \frac{a}{b} → (a)/(b)   or  a/b when simple
  s = s.replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, (_m, num, den) => {
    const n = latexToReadable(num)
    const d = latexToReadable(den)
    // Simple single-token → inline fraction
    if (/^[\dα-ωΑ-Ωa-zA-Z]$/.test(n) && /^[\dα-ωΑ-Ωa-zA-Z]$/.test(d)) {
      return n + '/' + d
    }
    return '(' + n + ')/(' + d + ')'
  })

  // \sqrt{expr} → √expr
  s = s.replace(/\\sqrt\{([^}]*)\}/g, (_m, expr) => '√' + latexToReadable(expr))
  s = s.replace(/\\sqrt(\d)/g, (_m, d) => '√' + d)

  // \sqrt[n]{expr} → ⁿ√expr
  s = s.replace(/\\sqrt\[(\d+)\]\{([^}]*)\}/g, (_m, n, expr) => {
    const sup = n.split('').map((c: string) => SUPERSCRIPT[c] || c).join('')
    return sup + '√' + latexToReadable(expr)
  })

  // --- 2. Replace commands with arguments {x} ---
  s = s.replace(/\\(overline|bar|hat|tilde|dot|ddot|vec)\{([^}]+)\}/g, (_m, cmd, arg) => {
    const sym = LATEX_SYMBOLS[cmd] || ''
    return latexToReadable(arg) + sym
  })

  // \text{...} → keep inner text
  s = s.replace(/\\text\{([^}]*)\}/g, (_m, text) => text)

  // \mathbf{...}, \mathrm{...}, \mathit{...} → strip wrapper
  s = s.replace(/\\math(?:bf|rm|it|sf|tt|bb|cal|frak)\{([^}]*)\}/g, (_m, inner) => latexToReadable(inner))

  // --- 3. Replace standalone commands (no args) ---
  s = s.replace(/\\([a-zA-Z]+)/g, (_m, cmd) => LATEX_SYMBOLS[cmd] || '\\' + cmd)

  // --- 4. Handle subscripts / superscripts ---
  // _{expr}  → subscript
  s = s.replace(/_\{([^}]+)\}/g, (_m, expr) => {
    const inner = latexToReadable(expr)
    return inner.split('').map((c: string) => SUBSCRIPT[c] || c).join('')
  })
  // _x (single char)
  s = s.replace(/_([\da-zA-Z])/g, (_m, ch) => SUBSCRIPT[ch] || '_' + ch)

  // ^{expr} → superscript
  s = s.replace(/\^\{([^}]+)\}/g, (_m, expr) => {
    const inner = latexToReadable(expr)
    return inner.split('').map((c: string) => SUPERSCRIPT[c] || c).join('')
  })
  // ^x (single char)
  s = s.replace(/\^([\da-zA-Z])/g, (_m, ch) => SUPERSCRIPT[ch] || '^' + ch)

  // --- 5. Clean up braces that remain ---
  s = s.replace(/\{([^}]*)\}/g, (_m, inner) => latexToReadable(inner))

  // --- 6. Replace remaining backslash-escaped chars ---
  s = s.replace(/\\([&,%;#$_{}])/g, (_m, ch) => ch)
  s = s.replace(/\\,/g, ' ')
  s = s.replace(/\\;/g, ' ')
  s = s.replace(/\\!/g, '')
  s = s.replace(/\\quad/g, '  ')
  s = s.replace(/\\qquad/g, '    ')

  return s.trim()
}

/**
 * Split text into segments: plain text and math expressions.
 * Handles both $...$ (inline) and $$...$$ (display) math.
 */
function parseMathSegments(text: string): Array<{ type: 'text' | 'math'; content: string }> {
  const segments: Array<{ type: 'text' | 'math'; content: string }> = []
  let remaining = text

  while (remaining.length > 0) {
    // Check for display math $$...$$ first
    const displayStart = remaining.indexOf('$$')
    if (displayStart !== -1) {
      const displayEnd = remaining.indexOf('$$', displayStart + 2)
      if (displayEnd !== -1) {
        if (displayStart > 0) {
          segments.push({ type: 'text', content: remaining.substring(0, displayStart) })
        }
        segments.push({ type: 'math', content: remaining.substring(displayStart + 2, displayEnd) })
        remaining = remaining.substring(displayEnd + 2)
        continue
      }
    }

    // Check for inline math $...$
    const inlineStart = remaining.indexOf('$')
    if (inlineStart !== -1) {
      const inlineEnd = remaining.indexOf('$', inlineStart + 1)
      if (inlineEnd !== -1) {
        if (inlineStart > 0) {
          segments.push({ type: 'text', content: remaining.substring(0, inlineStart) })
        }
        segments.push({ type: 'math', content: remaining.substring(inlineStart + 1, inlineEnd) })
        remaining = remaining.substring(inlineEnd + 1)
        continue
      }
    }

    // No more math delimiters
    segments.push({ type: 'text', content: remaining })
    break
  }

  return segments
}

/**
 * Lightweight math text renderer for ScrollView contexts.
 * Renders math as styled text (no WebView) to avoid Android layout issues.
 * Tapping a message opens a modal with full KaTeX rendering.
 */
export default function MathText({
  text,
  fontSize = 14,
  lineH = 22,
  color = '#1a1a1a',
  backgroundColor = 'transparent',
}: Props) {
  const hasMath = useMemo(() => /\$[^$]+\$/.test(text), [text])
  const segments = useMemo(() => hasMath ? parseMathSegments(text) : [], [text, hasMath])

  const [modalVisible, setModalVisible] = React.useState(false)

  if (!hasMath) return null

  const html = buildKaTeXHtml(text, fontSize, lineH, color, backgroundColor)

  return (
    <View>
      <TouchableOpacity
        activeOpacity={0.7}
        onPress={() => setModalVisible(true)}
      >
        <View style={styles.inlineContainer}>
          {segments.map((seg, i) => {
            if (seg.type === 'text') {
              return (
                <Text key={i} style={[styles.inlineText, { fontSize, lineHeight: lineH, color }]}>
                  {seg.content}
                </Text>
              )
            }
            // Math segment — render as human-readable Unicode
            const readable = latexToReadable(seg.content)
            return (
              <Text key={i} style={[styles.mathSegment, { fontSize, lineHeight: lineH, color }]}>
                {readable}
              </Text>
            )
          })}
        </View>
      </TouchableOpacity>

      {/* Full KaTeX rendering in modal (WebView outside ScrollView) */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>数学公式</Text>
            <IconButton icon="close" size={24} onPress={() => setModalVisible(false)} />
          </View>
          <WebView
            source={{ html }}
            originWhitelist={['*']}
            style={styles.modalWebView}
            javaScriptEnabled
            domStorageEnabled={false}
            cacheEnabled
          />
        </View>
      </Modal>
    </View>
  )
}

function buildKaTeXHtml(
  text: string,
  fontSize: number,
  lineH: number,
  color: string,
  backgroundColor: string,
): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  const withDisplay = escaped.replace(/\$\$([^$]+)\$\$/g, (_m, formula) => {
    return `<span class="katex-display" data-formula="${encodeURIComponent(formula)}"></span>`
  })
  const withInline = withDisplay.replace(/\$([^$]+)\$/g, (_m, formula) => {
    return `<span class="katex-inline" data-formula="${encodeURIComponent(formula)}"></span>`
  })

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<link rel="stylesheet" href="${KATEX_CSS_CDN}">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: ${fontSize + 2}px;
    line-height: ${lineH + 4}px;
    color: ${color};
    background-color: ${backgroundColor};
    padding: 16px;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  .katex-inline { display: inline; }
  .katex-display { display: block; text-align: center; margin: 8px 0; }
  .katex { font-size: ${fontSize + 3}px; }
  .katex-display .katex { font-size: ${fontSize + 4}px; }
</style>
</head>
<body>
<div id="content">${withInline}</div>
<script src="${KATEX_JS_CDN}"></script>
<script>
(function() {
  function renderAll() {
    if (typeof katex === 'undefined') {
      setTimeout(renderAll, 100);
      return;
    }
    document.querySelectorAll('.katex-inline').forEach(function(el) {
      try {
        katex.render(decodeURIComponent(el.getAttribute('data-formula')), el, { throwOnError: false, displayMode: false });
      } catch(e) {
        el.textContent = '$' + decodeURIComponent(el.getAttribute('data-formula')) + '$';
      }
    });
    document.querySelectorAll('.katex-display').forEach(function(el) {
      try {
        katex.render(decodeURIComponent(el.getAttribute('data-formula')), el, { throwOnError: false, displayMode: true });
      } catch(e) {
        el.textContent = '$$' + decodeURIComponent(el.getAttribute('data-formula')) + '$$';
      }
    });
  }
  renderAll();
})();
</script>
</body>
</html>`
}

const styles = StyleSheet.create({
  inlineContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  inlineText: {
    color: '#1a1a1a',
  },
  mathSegment: {
    fontStyle: 'italic',
    letterSpacing: 0.3,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#fff',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e0e0e0',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  modalWebView: {
    flex: 1,
    backgroundColor: '#fff',
  },
})
