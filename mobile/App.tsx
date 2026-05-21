import React from 'react'
import { StatusBar } from 'react-native'
import { PaperProvider, MD3DarkTheme, MD3LightTheme, adaptNavigationTheme } from 'react-native-paper'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import RootNavigator from './src/navigation/RootNavigator'

const theme = {
  ...MD3LightTheme,
  colors: {
    ...MD3LightTheme.colors,
    primary: '#6366f1',
    primaryContainer: '#e0e7ff',
    secondary: '#a5b4fc',
    background: '#f5f5f5',
    surface: '#ffffff',
    error: '#f5222d',
  },
  roundness: 8,
}

export default function App() {
  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        <StatusBar barStyle="dark-content" backgroundColor="#fff" />
        <RootNavigator />
      </PaperProvider>
    </SafeAreaProvider>
  )
}