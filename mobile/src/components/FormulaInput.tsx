import React, { useState, useRef } from 'react'
import { View, StyleSheet, TextInput, TouchableOpacity, ScrollView } from 'react-native'
import { Text, IconButton } from 'react-native-paper'

interface Props {
  value: string
  onChangeText: (text: string) => void
  placeholder?: string
  label?: string
  onDelete?: () => void
}

// Unicode math symbols organized by category
const MATH_SYMBOLS = {
  superscript: ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹', 'ⁿ', 'ⁱ'],
  subscript: ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'],
  common: ['√', 'π', '∞', '∫', '∑', '∏', '±', '×', '÷', '°'],
  relations: ['≤', '≥', '≠', '≈', '≡', '∼', '∝', '∈', '∉'],
  greek: ['α', 'β', 'γ', 'δ', 'ε', 'θ', 'λ', 'μ', 'σ', 'φ', 'ω', 'Δ', 'Σ', 'Π'],
  arrows: ['→', '←', '⇒', '⇐', '⇔', '↦'],
  geometry: ['∠', '⊥', '∥', '△', '□', '○'],
}

export default function FormulaInput({ value, onChangeText, placeholder, label, onDelete }: Props) {
  const inputRef = useRef<TextInput>(null)
  const [cursorPosition, setCursorPosition] = useState(value.length)
  const [isFocused, setIsFocused] = useState(false)

  const insertSymbol = (symbol: string) => {
    const before = value.substring(0, cursorPosition)
    const after = value.substring(cursorPosition)
    const newValue = before + symbol + after
    onChangeText(newValue)
    setCursorPosition(cursorPosition + symbol.length)
  }

  const renderSymbolRow = (symbols: string[], rowLabel: string) => (
    <View style={styles.symbolRow}>
      <Text style={styles.symbolLabel}>{rowLabel}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.symbolScroll}>
        <View style={styles.symbolGroup}>
          {symbols.map((symbol, idx) => (
            <TouchableOpacity
              key={idx}
              style={styles.symbolButton}
              onPress={() => insertSymbol(symbol)}
            >
              <Text style={styles.symbolText}>{symbol}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  )

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        {label && <Text style={styles.label}>{label}</Text>}
        {onDelete && (
          <TouchableOpacity onPress={onDelete} style={styles.deleteButton}>
            <Text style={styles.deleteText}>删除</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.inputWrapper}>
        <TextInput
          ref={inputRef}
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder || "输入公式，如 x² + y² = 1"}
          placeholderTextColor="#999"
          onSelectionChange={(e) => setCursorPosition(e.nativeEvent.selection.start)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
        />
        {value.length > 0 && (
          <IconButton
            icon="close"
            size={18}
            onPress={() => onChangeText('')}
            style={styles.clearButton}
          />
        )}
      </View>

      {/* Symbol toolbar - only show when focused */}
      {isFocused && (
        <View style={styles.toolbar}>
          {renderSymbolRow(MATH_SYMBOLS.superscript, '上标')}
          {renderSymbolRow(MATH_SYMBOLS.subscript, '下标')}
          {renderSymbolRow(MATH_SYMBOLS.common, '常用')}
          {renderSymbolRow(MATH_SYMBOLS.greek, '希腊')}
          {renderSymbolRow(MATH_SYMBOLS.relations, '关系')}
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  label: {
    fontSize: 14,
    color: '#6b7280',
  },
  deleteButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  deleteText: {
    fontSize: 12,
    color: '#ef4444',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 8,
    backgroundColor: '#fff',
    width: '100%',
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#1f2937',
    fontFamily: 'monospace',
  },
  clearButton: {
    margin: 0,
    width: 44,
    height: 44,
  },
  toolbar: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
  },
  symbolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  symbolLabel: {
    width: 40,
    fontSize: 12,
    color: '#6b7280',
    marginRight: 8,
  },
  symbolScroll: {
    flex: 1,
  },
  symbolGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  symbolButton: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  symbolText: {
    fontSize: 18,
    color: '#1f2937',
  },
})
