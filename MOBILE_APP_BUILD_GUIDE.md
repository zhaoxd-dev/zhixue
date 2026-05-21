# React Native 移动端 App - 编译、安装与调试指南

## ⚠️ 重要提示

**在开始之前，请先阅读 `mobile/ANDROID_SETUP_REQUIRED.md`！**

当前项目缺少 Android 原生项目结构（`android/` 目录），需要先完成初始化才能编译运行。

**快速初始化命令：**
```bash
cd C:\Users\zhaox11\jiayi\knowledge
npx @react-native-community/cli@latest init ZhixueMobileTemp --version 0.76.9 --skip-install
xcopy ZhixueMobileTemp\android mobile\android\ /E /I /Y
xcopy ZhixueMobileTemp\ios mobile\ios\ /E /I /Y
copy ZhixueMobileTemp\*.js mobile\ /Y
copy ZhixueMobileTemp\*.json mobile\ /Y
rmdir /S /Q ZhixueMobileTemp
cd mobile
npm install --legacy-peer-deps
```

详细说明请参考 `mobile/ANDROID_SETUP_REQUIRED.md`。

---

## 目录
1. [环境准备](#环境准备)
2. [项目配置](#项目配置)
3. [Android 编译与安装](#android-编译与安装)
4. [iOS 编译与安装](#ios-编译与安装)
5. [调试技巧](#调试技巧)
6. [常见问题](#常见问题)

---

## 环境准备

### 1. 基础环境

#### Windows (Android 开发)

**必需软件：**
- ✅ Node.js 18+ (已安装)
- ✅ Python 3.x (已安装)
- ✅ Git (已安装)
- ⚠️ Java Development Kit (JDK) 17
- ⚠️ Android Studio
- ⚠️ Android SDK

**安装步骤：**

#### 1.1 安装 JDK 17

```bash
# 下载 JDK 17
# https://www.oracle.com/java/technologies/javase/jdk17-archive-downloads.html
# 或使用 OpenJDK
# https://adoptium.net/

# 安装后设置环境变量
# Windows 系统变量：
JAVA_HOME=C:\Program Files\Java\jdk-17
Path=%JAVA_HOME%\bin

# 验证安装
java -version
# 输出应该是：java version "17.x.x"
```

#### 1.2 安装 Android Studio

```bash
# 1. 下载 Android Studio
# https://developer.android.com/studio

# 2. 安装时选择以下组件：
# - Android SDK
# - Android SDK Platform
# - Android Virtual Device (AVD)

# 3. 打开 Android Studio
# Tools → SDK Manager → SDK Platforms
# 勾选安装：
# - Android 13.0 (Tiramisu) API Level 33
# - Android 12.0 (S) API Level 31

# Tools → SDK Manager → SDK Tools
# 勾选安装：
# - Android SDK Build-Tools 33.0.0
# - Android Emulator
# - Android SDK Platform-Tools
# - Intel x86 Emulator Accelerator (HAXM installer)
```

#### 1.3 配置环境变量

**Windows 系统环境变量：**

```bash
# 新建系统变量
ANDROID_HOME=C:\Users\你的用户名\AppData\Local\Android\Sdk

# 添加到 Path
%ANDROID_HOME%\platform-tools
%ANDROID_HOME%\emulator
%ANDROID_HOME%\tools
%ANDROID_HOME%\tools\bin

# 验证
adb version
# 输出：Android Debug Bridge version x.x.x
```

#### 1.4 验证环境

```bash
# 检查 React Native 环境
npx react-native doctor

# 输出应该全部是 ✓
# ✓ Node.js
# ✓ npm
# ✓ Android SDK
# ✓ Android Studio
# ✓ JDK
```

### 2. macOS (iOS + Android 开发)

**必需软件：**
- Node.js 18+
- Watchman
- Xcode 14+
- CocoaPods
- Android Studio (如需 Android 开发)

**安装步骤：**

```bash
# 1. 安装 Homebrew (如未安装)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 2. 安装 Node.js
brew install node

# 3. 安装 Watchman
brew install watchman

# 4. 安装 CocoaPods
sudo gem install cocoapods

# 5. 安装 Xcode
# 从 App Store 下载安装 Xcode
# 安装后运行：
sudo xcode-select --switch /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -runFirstLaunch

# 6. 验证环境
npx react-native doctor
```

---

## 项目配置

### 1. 安装依赖

```bash
cd C:\Users\zhaox11\jiayi\knowledge\mobile

# 安装 npm 依赖
npm install --legacy-peer-deps

# 如果是 macOS，还需要安装 iOS 依赖
cd ios
pod install
cd ..
```

### 2. 配置后端 API 地址

**文件：** `mobile/src/services/api.ts`

```typescript
// 开发环境配置
const API_BASE_URL = Platform.select({
  // Android 模拟器访问本机
  android: 'http://10.0.2.2:8000/api',
  
  // iOS 模拟器访问本机
  ios: 'http://localhost:8000/api',
  
  // 真机需要使用电脑的局域网 IP
  // android: 'http://192.168.1.100:8000/api',
  // ios: 'http://192.168.1.100:8000/api',
})
```

**获取本机 IP 地址：**

```bash
# Windows
ipconfig
# 查找 "无线局域网适配器 WLAN" 或 "以太网适配器"
# IPv4 地址：192.168.x.x

# macOS/Linux
ifconfig | grep "inet "
# 或
ip addr show
```

### 3. 修改 API 配置（如需真机测试）

```bash
# 编辑 api.ts
cd mobile/src/services
notepad api.ts  # Windows
# 或
code api.ts     # VS Code
```

修改为：
```typescript
const API_BASE_URL = Platform.select({
  android: 'http://192.168.1.100:8000/api',  // 替换为你的 IP
  ios: 'http://192.168.1.100:8000/api',
})
```

---

## Android 编译与安装

### 方式1：使用 Android 模拟器（推荐新手）

#### 1.1 创建模拟器

```bash
# 打开 Android Studio
# Tools → Device Manager → Create Device

# 选择设备：
# - Phone → Pixel 5 (推荐)

# 选择系统镜像：
# - Release Name: Tiramisu
# - API Level: 33
# - ABI: x86_64

# 完成创建
```

#### 1.2 启动模拟器

```bash
# 方式1：通过 Android Studio
# Device Manager → 点击 ▶️ 启动

# 方式2：通过命令行
emulator -list-avds
# 输出模拟器名称，例如：Pixel_5_API_33

emulator -avd Pixel_5_API_33

# 验证模拟器已连接
adb devices
# 输出：
# List of devices attached
# emulator-5554   device
```

#### 1.3 启动后端服务

```bash
# 新开一个终端
cd C:\Users\zhaox11\jiayi\knowledge\backend

# 启动后端（确保使用 0.0.0.0 监听所有网络接口）
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

#### 1.4 运行 React Native App

```bash
# 新开一个终端
cd C:\Users\zhaox11\jiayi\knowledge\mobile

# 启动 Metro Bundler
npm start

# 新开另一个终端，运行 Android
npm run android

# 或者一步到位
npm run android
# Metro 会自动启动
```

**首次编译时间：** 5-10 分钟（下载依赖、编译原生代码）

**成功标志：**
```
info Successfully built the app
info Installing the app...
info Launching the app...
```

模拟器会自动安装并启动 App。

### 方式2：使用真机（推荐实际测试）

#### 2.1 准备真机

**Android 手机设置：**

1. **开启开发者选项**
   - 设置 → 关于手机 → 连续点击"版本号" 7次
   - 返回设置，找到"开发者选项"

2. **开启 USB 调试**
   - 开发者选项 → USB 调试（开启）
   - USB 配置 → 选择"文件传输"或"MTP"

3. **连接电脑**
   - 使用 USB 数据线连接手机和电脑
   - 手机弹出"允许 USB 调试"提示，点击"允许"

#### 2.2 验证连接

```bash
# 查看已连接设备
adb devices

# 输出示例：
# List of devices attached
# 1234567890ABCDEF    device
```

如果显示 `unauthorized`，检查手机是否允许 USB 调试。

#### 2.3 修改 API 地址（重要！）

```bash
# 获取电脑 IP
ipconfig
# 例如：192.168.1.100

# 修改 mobile/src/services/api.ts
const API_BASE_URL = 'http://192.168.1.100:8000/api'
```

#### 2.4 运行 App

```bash
# 确保后端运行在 0.0.0.0:8000
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# 运行 Android App
cd mobile
npm run android
```

App 会自动安装到真机并启动。

### 方式3：生成 APK 安装包

#### 3.1 生成 Debug APK（快速测试）

```bash
cd mobile/android

# Windows
gradlew assembleDebug

# macOS/Linux
./gradlew assembleDebug

# APK 位置：
# android/app/build/outputs/apk/debug/app-debug.apk
```

#### 3.2 安装 APK 到手机

```bash
# 方式1：通过 adb 安装
adb install android/app/build/outputs/apk/debug/app-debug.apk

# 方式2：复制到手机，手动安装
# 将 app-debug.apk 复制到手机
# 在手机上点击安装
```

#### 3.3 生成 Release APK（正式发布）

**步骤1：生成签名密钥**

```bash
cd mobile/android/app

# 生成密钥
keytool -genkeypair -v -storetype PKCS12 -keystore zhixue-release-key.keystore -alias zhixue-key-alias -keyalg RSA -keysize 2048 -validity 10000

# 输入信息：
# 密钥库口令：输入密码（记住！）
# 姓名：你的名字
# 组织单位：你的组织
# 组织：你的公司
# 城市：你的城市
# 省份：你的省份
# 国家代码：CN
```

**步骤2：配置签名**

创建 `mobile/android/gradle.properties`：

```properties
MYAPP_RELEASE_STORE_FILE=zhixue-release-key.keystore
MYAPP_RELEASE_KEY_ALIAS=zhixue-key-alias
MYAPP_RELEASE_STORE_PASSWORD=你的密钥库密码
MYAPP_RELEASE_KEY_PASSWORD=你的密钥密码
```

编辑 `mobile/android/app/build.gradle`：

```gradle
android {
    ...
    signingConfigs {
        release {
            if (project.hasProperty('MYAPP_RELEASE_STORE_FILE')) {
                storeFile file(MYAPP_RELEASE_STORE_FILE)
                storePassword MYAPP_RELEASE_STORE_PASSWORD
                keyAlias MYAPP_RELEASE_KEY_ALIAS
                keyPassword MYAPP_RELEASE_KEY_PASSWORD
            }
        }
    }
    buildTypes {
        release {
            ...
            signingConfig signingConfigs.release
        }
    }
}
```

**步骤3：编译 Release APK**

```bash
cd mobile/android

# 清理
gradlew clean

# 编译 Release
gradlew assembleRelease

# APK 位置：
# android/app/build/outputs/apk/release/app-release.apk
```

**步骤4：安装 Release APK**

```bash
adb install android/app/build/outputs/apk/release/app-release.apk
```

---

## iOS 编译与安装

### 前提条件
- macOS 系统
- Xcode 14+
- Apple Developer 账号（真机测试需要）

### 方式1：使用 iOS 模拟器

#### 1.1 安装 iOS 依赖

```bash
cd mobile/ios
pod install
cd ..
```

#### 1.2 启动模拟器

```bash
# 列出可用模拟器
xcrun simctl list devices

# 启动指定模拟器（例如 iPhone 14）
open -a Simulator --args -CurrentDeviceUDID <UDID>

# 或者通过 Xcode
# Xcode → Window → Devices and Simulators → Simulators
```

#### 1.3 运行 App

```bash
cd mobile

# 运行 iOS
npm run ios

# 或指定模拟器
npx react-native run-ios --simulator="iPhone 14"
```

### 方式2：使用真机

#### 2.1 配置 Xcode

```bash
# 打开项目
cd mobile/ios
open ZhixueMobile.xcworkspace

# 在 Xcode 中：
# 1. 选择项目 → Signing & Capabilities
# 2. Team：选择你的 Apple Developer 账号
# 3. Bundle Identifier：修改为唯一标识（例如：com.yourname.zhixue）
```

#### 2.2 连接 iPhone

1. 使用 USB 数据线连接 iPhone 和 Mac
2. iPhone 弹出"信任此电脑"，点击"信任"
3. Xcode 顶部选择你的 iPhone 设备

#### 2.3 运行 App

```bash
# 方式1：通过 Xcode
# 点击 ▶️ Run 按钮

# 方式2：通过命令行
npx react-native run-ios --device "你的iPhone名称"
```

首次运行时，iPhone 会提示"不受信任的开发者"：
- 设置 → 通用 → VPN与设备管理 → 开发者App → 信任

---

## 调试技巧

### 1. 开启开发者菜单

**Android：**
- 模拟器：按 `Ctrl + M` (Windows) 或 `Cmd + M` (macOS)
- 真机：摇晃手机

**iOS：**
- 模拟器：按 `Cmd + D`
- 真机：摇晃手机

**开发者菜单选项：**
- Reload：重新加载 JS
- Debug：打开 Chrome DevTools
- Enable Fast Refresh：启用热重载
- Show Inspector：显示元素检查器
- Show Perf Monitor：显示性能监控

### 2. Chrome DevTools 调试

```bash
# 1. 开启开发者菜单
# 2. 选择 "Debug"
# 3. 浏览器自动打开 http://localhost:8081/debugger-ui/
# 4. 打开浏览器开发者工具（F12）
# 5. 在 Console 中查看日志，在 Sources 中设置断点
```

### 3. React Native Debugger（推荐）

```bash
# 安装 React Native Debugger
# https://github.com/jhen0409/react-native-debugger/releases

# 启动 React Native Debugger
# 开启开发者菜单 → Debug

# 功能：
# - Redux DevTools
# - React DevTools
# - Network Inspector
# - Console
```

### 4. 查看日志

**Android：**
```bash
# 实时查看日志
adb logcat

# 过滤 React Native 日志
adb logcat *:S ReactNative:V ReactNativeJS:V

# 清空日志
adb logcat -c
```

**iOS：**
```bash
# 通过 Xcode
# Window → Devices and Simulators → 选择设备 → Open Console

# 或使用命令行
xcrun simctl spawn booted log stream --predicate 'processImagePath endswith "ZhixueMobile"'
```

### 5. 网络请求调试

**方式1：使用 Flipper（推荐）**

```bash
# 安装 Flipper
# https://fbflipper.com/

# 启动 Flipper
# 自动检测运行中的 App
# Network 插件可查看所有 HTTP 请求
```

**方式2：使用 React Native Debugger**
- Network 标签页显示所有请求
- 可查看请求头、响应体、状态码

**方式3：使用 Charles Proxy**
```bash
# 安装 Charles
# https://www.charlesproxy.com/

# 配置手机代理
# 设置 → WLAN → 长按网络 → 修改网络 → 代理 → 手动
# 主机名：电脑 IP
# 端口：8888

# Charles 中查看所有请求
```

### 6. 热重载（Fast Refresh）

**自动启用**，修改代码后自动刷新：
- 修改组件代码 → 自动刷新
- 修改样式 → 自动刷新
- 修改 Redux/Zustand → 保持状态刷新

**手动刷新：**
- Android：双击 `R` 键
- iOS：`Cmd + R`

### 7. 性能优化调试

```bash
# 开启性能监控
# 开发者菜单 → Show Perf Monitor

# 显示：
# - RAM：内存使用
# - JS：JavaScript 线程帧率
# - UI：UI 线程帧率
# - Views：视图数量

# 目标：
# - JS 和 UI 帧率保持在 60 FPS
# - 内存使用稳定，无泄漏
```

### 8. 常用调试命令

```bash
# 清除缓存并重启
npm start -- --reset-cache

# 清除 Android 缓存
cd android
gradlew clean
cd ..

# 清除 iOS 缓存
cd ios
rm -rf build
pod deintegrate
pod install
cd ..

# 重新安装依赖
rm -rf node_modules
npm install --legacy-peer-deps

# 完全重置
rm -rf node_modules android/build ios/build
npm install --legacy-peer-deps
cd ios && pod install && cd ..
```

---

## 常见问题

### Q1: Metro Bundler 启动失败

**错误：** `Error: ENOSPC: System limit for number of file watchers reached`

**解决：**
```bash
# Linux/macOS
echo fs.inotify.max_user_watches=524288 | sudo tee -a /etc/sysctl.conf
sudo sysctl -p

# Windows
# 重启电脑
```

### Q2: Android 编译失败 - SDK 未找到

**错误：** `SDK location not found`

**解决：**
```bash
# 创建 mobile/android/local.properties
sdk.dir=C:\\Users\\你的用户名\\AppData\\Local\\Android\\Sdk

# 或设置环境变量
ANDROID_HOME=C:\Users\你的用户名\AppData\Local\Android\Sdk
```

### Q3: 无法连接后端 API

**错误：** `Network request failed`

**检查清单：**
1. 后端是否启动？`http://localhost:8000/api/health`
2. 防火墙是否阻止？关闭防火墙测试
3. API 地址是否正确？
   - 模拟器：`http://10.0.2.2:8000/api` (Android) 或 `http://localhost:8000/api` (iOS)
   - 真机：`http://192.168.x.x:8000/api`（电脑局域网 IP）
4. 手机和电脑是否在同一网络？

**测试连接：**
```bash
# 在手机浏览器中访问
http://192.168.x.x:8000/api/health

# 应该返回：{"status":"ok"}
```

### Q4: iOS 编译失败 - CocoaPods 问题

**错误：** `pod install` 失败

**解决：**
```bash
cd ios

# 清理 CocoaPods 缓存
pod cache clean --all
rm -rf Pods
rm Podfile.lock

# 重新安装
pod install

# 如果还失败，更新 CocoaPods
sudo gem install cocoapods
pod repo update
pod install
```

### Q5: 真机安装失败 - 签名问题

**错误：** `Code signing is required`

**解决：**
1. Xcode → 项目 → Signing & Capabilities
2. 勾选 "Automatically manage signing"
3. 选择你的 Team（Apple Developer 账号）
4. 修改 Bundle Identifier 为唯一值

### Q6: App 闪退或白屏

**排查步骤：**

1. **查看日志**
```bash
# Android
adb logcat *:E

# iOS
# Xcode → Window → Devices and Simulators → Console
```

2. **检查 Metro Bundler**
```bash
# 确保 Metro 正在运行
npm start
```

3. **清除缓存**
```bash
npm start -- --reset-cache
```

4. **重新安装 App**
```bash
# Android
adb uninstall com.zhixuemobile
npm run android

# iOS
# Xcode → Product → Clean Build Folder
npm run ios
```

### Q7: 图片不显示

**原因：** React Native 0.76+ 需要配置图片加载

**解决：**
```typescript
// 检查 Image 组件使用
<Image source={{ uri: 'http://...' }} />

// 确保 API 返回完整 URL
// 后端：http://192.168.1.100:8000/uploads/xxx.jpg
```

### Q8: TypeScript 类型错误

**错误：** `Cannot find module 'react-native-xxx'`

**解决：**
```bash
# 安装类型定义
npm install --save-dev @types/react-native-xxx

# 或在 declarations.d.ts 中声明
declare module 'react-native-xxx'
```

### Q9: Android 模拟器很慢

**优化方案：**

1. **启用硬件加速**
   - BIOS 中启用 VT-x / AMD-V
   - 安装 Intel HAXM

2. **使用 x86_64 镜像**
   - 不要使用 ARM 镜像

3. **分配更多资源**
   - Device Manager → 编辑设备 → Show Advanced Settings
   - RAM: 4GB+
   - VM heap: 512MB+

4. **使用真机**
   - 真机性能远超模拟器

### Q10: 权限问题

**Android 权限：**

编辑 `android/app/src/main/AndroidManifest.xml`：
```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.CAMERA" />
<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" />
<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" />
```

**iOS 权限：**

编辑 `ios/ZhixueMobile/Info.plist`：
```xml
<key>NSCameraUsageDescription</key>
<string>需要访问相机以拍摄题目</string>
<key>NSPhotoLibraryUsageDescription</key>
<string>需要访问相册以选择图片</string>
```

---

## 完整流程总结

### 首次运行（Android 模拟器）

```bash
# 1. 安装依赖
cd C:\Users\zhaox11\jiayi\knowledge\mobile
npm install --legacy-peer-deps

# 2. 启动后端
cd ..\backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# 3. 启动 Android 模拟器
# 通过 Android Studio → Device Manager → 启动模拟器

# 4. 运行 App
cd ..\mobile
npm run android

# 5. 等待编译和安装（首次需要 5-10 分钟）

# 6. App 自动启动，可以开始使用
```

### 真机测试（Android）

```bash
# 1. 获取电脑 IP
ipconfig
# 例如：192.168.1.100

# 2. 修改 API 地址
# 编辑 mobile/src/services/api.ts
const API_BASE_URL = 'http://192.168.1.100:8000/api'

# 3. 连接手机（USB 调试已开启）
adb devices

# 4. 启动后端
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# 5. 运行 App
cd mobile
npm run android

# 6. App 安装到真机并启动
```

### 生成 APK 安装包

```bash
# 1. 编译 Debug APK
cd mobile/android
gradlew assembleDebug

# 2. APK 位置
# android/app/build/outputs/apk/debug/app-debug.apk

# 3. 安装到手机
adb install app/build/outputs/apk/debug/app-debug.apk

# 4. 或复制 APK 到手机手动安装
```

---

## 开发工作流

### 日常开发

```bash
# 1. 启动后端
cd backend
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

# 2. 启动 Metro（新终端）
cd mobile
npm start

# 3. 运行 App（新终端）
npm run android
# 或
npm run ios

# 4. 修改代码，自动热重载

# 5. 如需重新加载
# 开发者菜单 → Reload
# 或双击 R 键（Android）
```

### 调试流程

```bash
# 1. 开启 Chrome DevTools
# 开发者菜单 → Debug

# 2. 查看日志
adb logcat *:S ReactNative:V ReactNativeJS:V

# 3. 检查网络请求
# 使用 Flipper 或 React Native Debugger

# 4. 性能监控
# 开发者菜单 → Show Perf Monitor
```

### 发布准备

```bash
# 1. 更新版本号
# android/app/build.gradle
versionCode 1
versionName "1.0.0"

# ios/ZhixueMobile/Info.plist
CFBundleShortVersionString: 1.0.0
CFBundleVersion: 1

# 2. 生成签名密钥（首次）
keytool -genkeypair -v -storetype PKCS12 -keystore zhixue-release-key.keystore -alias zhixue-key-alias -keyalg RSA -keysize 2048 -validity 10000

# 3. 配置签名
# 编辑 android/gradle.properties 和 android/app/build.gradle

# 4. 编译 Release APK
cd android
gradlew assembleRelease

# 5. APK 位置
# android/app/build/outputs/apk/release/app-release.apk

# 6. 测试 Release 版本
adb install app/build/outputs/apk/release/app-release.apk
```

---

## 推荐工具

### 必备工具
- ✅ **Android Studio** - Android 开发环境
- ✅ **Xcode** - iOS 开发环境（macOS）
- ✅ **VS Code** - 代码编辑器
- ✅ **React Native Debugger** - 调试工具

### 可选工具
- **Flipper** - Facebook 官方调试工具
- **Charles Proxy** - 网络抓包工具
- **Postman** - API 测试工具
- **Reactotron** - React Native 调试工具

### VS Code 插件
- React Native Tools
- ES7+ React/Redux/React-Native snippets
- Prettier - Code formatter
- ESLint

---

## 参考资源

### 官方文档
- [React Native 官方文档](https://reactnative.dev/docs/getting-started)
- [React Navigation 文档](https://reactnavigation.org/docs/getting-started)
- [React Native Paper 文档](https://callstack.github.io/react-native-paper/)

### 环境配置
- [Android Studio 下载](https://developer.android.com/studio)
- [Xcode 下载](https://developer.apple.com/xcode/)
- [JDK 17 下载](https://adoptium.net/)

### 调试工具
- [React Native Debugger](https://github.com/jhen0409/react-native-debugger)
- [Flipper](https://fbflipper.com/)
- [Charles Proxy](https://www.charlesproxy.com/)

### 社区资源
- [React Native 中文网](https://reactnative.cn/)
- [Stack Overflow](https://stackoverflow.com/questions/tagged/react-native)
- [GitHub Issues](https://github.com/facebook/react-native/issues)

---

## 总结

本指南涵盖了从环境准备到发布的完整流程：

✅ **环境准备** - JDK、Android Studio、SDK 配置  
✅ **项目配置** - 依赖安装、API 地址配置  
✅ **模拟器开发** - 快速迭代开发  
✅ **真机测试** - 实际设备测试  
✅ **APK 打包** - Debug 和 Release 版本  
✅ **调试技巧** - Chrome DevTools、日志查看、网络调试  
✅ **常见问题** - 10+ 常见问题及解决方案  
✅ **开发工作流** - 日常开发、调试、发布流程  

按照本指南操作，即可成功编译、安装和调试 React Native 移动端 App！

如有问题，请参考"常见问题"章节或查阅官方文档。
