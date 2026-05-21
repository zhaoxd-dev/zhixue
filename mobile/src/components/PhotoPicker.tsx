import React from 'react'
import { View, StyleSheet, Alert, Platform } from 'react-native'
import { Button } from 'react-native-paper'
import { launchImageLibrary, launchCamera } from 'react-native-image-picker'
import { colors, spacing } from "../theme"

interface PhotoPickerProps {
  onPick: (uri: string, type: string, fileName: string) => void
  label?: string
}

export default function PhotoPicker({ onPick, label = '选择图片' }: PhotoPickerProps) {
  const handlePick = () => {
    Alert.alert('选择图片来源', undefined, [
      {
        text: '拍照',
        onPress: () => {
          launchCamera({ mediaType: 'photo', quality: 0.8 }, handleResponse)
        },
      },
      {
        text: '从相册选择',
        onPress: () => {
          launchImageLibrary({ mediaType: 'photo', quality: 0.8 }, handleResponse)
        },
      },
      { text: '取消', style: 'cancel' },
    ])
  }

  const handleResponse = (response: any) => {
    if (response.didCancel || response.errorCode) return
    const asset = response.assets?.[0]
    if (asset?.uri) {
      onPick(
        asset.uri,
        asset.type || 'image/jpeg',
        asset.fileName || `photo_${Date.now()}.jpg`
      )
    }
  }

  return (
    <View style={styles.container}>
      <Button
        mode="outlined"
        icon="camera"
        onPress={handlePick}
        style={styles.button}
        textColor={colors.primary}
      >
        {label}
      </Button>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { marginVertical: spacing.sm },
  button: { borderColor: colors.border },
})