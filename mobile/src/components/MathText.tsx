import React, { useMemo, useCallback, useRef } from 'react'
import { View, StyleSheet, Dimensions } from 'react-native'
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

/**
 * Renders text containing LaTeX math ($...$ or $$...$$) using KaTeX in a WebView.
 * Falls back to plain text rendering if no math delimiters are found.
 */
export default function MathText({
  text,
  fontSize = 14,
  lineH = 22,
  color = '#1a1a1a',
  backgroundColor = 'transparent',
}: Props) {
  const webViewRef = useRef<WebView>(null)
  const [contentH, setContentH] = React.useState(0)

  // Quick check: if no math delimiters, render as simple text
  const hasMath = useMemo(() => /\$[^$]+\$/.test(text), [text])

  const html = useMemo(() => {
    if (!hasMath) return ''

    // Escape text for safe HTML embedding
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')

    // Convert LaTeX delimiters to KaTeX render calls
    // Process display math ($$...$$) first, then inline ($...$)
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
    font-size: ${fontSize}px;
    line-height: ${lineH}px;
    color: ${color};
    background-color: ${backgroundColor};
    padding: 0;
    word-wrap: break-word;
    overflow-wrap: break-word;
  }
  .katex-inline { display: inline; }
  .katex-display { display: block; text-align: center; margin: 4px 0; }
  .katex { font-size: ${fontSize + 1}px; }
  .katex-display .katex { font-size: ${fontSize + 2}px; }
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
    var inlineEls = document.querySelectorAll('.katex-inline');
    inlineEls.forEach(function(el) {
      try {
        katex.render(decodeURIComponent(el.getAttribute('data-formula')), el, { throwOnError: false, displayMode: false });
      } catch(e) {
        el.textContent = '$' + decodeURIComponent(el.getAttribute('data-formula')) + '$';
      }
    });
    var displayEls = document.querySelectorAll('.katex-display');
    displayEls.forEach(function(el) {
      try {
        katex.render(decodeURIComponent(el.getAttribute('data-formula')), el, { throwOnError: false, displayMode: true });
      } catch(e) {
        el.textContent = '$$' + decodeURIComponent(el.getAttribute('data-formula')) + '$$';
      }
    });
    // Report height to RN
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'height', height: document.body.scrollHeight }));
  }
  renderAll();
})();
</script>
</body>
</html>`
  }, [text, hasMath, fontSize, lineH, color, backgroundColor])

  const handleMessage = useCallback((event: any) => {
    try {
      const data = JSON.parse(event.nativeEvent.data)
      if (data.type === 'height' && data.height > 0) {
        setContentH(Math.ceil(data.height))
      }
    } catch {}
  }, [])

  if (!hasMath) {
    // No math — render as plain text in a simple HTML WebView for consistency
    // Actually, let caller handle the no-math case. Return null and let them use <Text>.
    return null
  }

  return (
    <View style={[styles.container, { height: contentH || lineH * 3 }]}>
      <WebView
        ref={webViewRef}
        source={{ html }}
        originWhitelist={['*']}
        scrollEnabled={false}
        bounces={false}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        onMessage={handleMessage}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled={false}
        cacheEnabled
        incognito={false}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  webview: {
    opacity: 0.99, // force rendering
    backgroundColor: 'transparent',
  },
})
