import React, { useEffect } from 'react'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import Icon from 'react-native-vector-icons/MaterialCommunityIcons'
import { useChildStore } from '../stores/childStore'
import { colors } from '../theme'

// Screens
import SessionListScreen from '../screens/Tutor/SessionListScreen'
import ChatScreen from '../screens/Tutor/ChatScreen'
import HomeworkListScreen from '../screens/Homework/HomeworkListScreen'
import HomeworkDetailScreen from '../screens/Homework/HomeworkDetailScreen'
import ErrorListScreen from '../screens/ErrorBook/ErrorListScreen'
import ErrorDetailScreen from '../screens/ErrorBook/ErrorDetailScreen'
import ErrorCreateScreen from '../screens/ErrorBook/ErrorCreateScreen'
import KnowledgeGraphScreen from '../screens/Knowledge/KnowledgeGraphScreen'
import ProfileScreen from '../screens/Profile/ProfileScreen'

const Tab = createBottomTabNavigator()

// --- Tutor Stack ---
const TutorStack = createNativeStackNavigator()
function TutorNavigator() {
  return (
    <TutorStack.Navigator>
      <TutorStack.Screen name="SessionList" component={SessionListScreen} options={{ title: 'AI 辅导' }} />
      <TutorStack.Screen name="Chat" component={ChatScreen} options={{ title: '对话' }} />
    </TutorStack.Navigator>
  )
}

// --- Homework Stack ---
const HomeworkStack = createNativeStackNavigator()
function HomeworkNavigator() {
  return (
    <HomeworkStack.Navigator>
      <HomeworkStack.Screen name="HomeworkList" component={HomeworkListScreen} options={{ title: '作业解析' }} />
      <HomeworkStack.Screen name="HomeworkDetail" component={HomeworkDetailScreen} options={{ title: '题目详情' }} />
    </HomeworkStack.Navigator>
  )
}

// --- ErrorBook Stack ---
const ErrorBookStack = createNativeStackNavigator()
function ErrorBookNavigator() {
  return (
    <ErrorBookStack.Navigator>
      <ErrorBookStack.Screen name="ErrorList" component={ErrorListScreen} options={{ title: '错题本' }} />
      <ErrorBookStack.Screen name="ErrorDetail" component={ErrorDetailScreen} options={{ title: '错题详情' }} />
      <ErrorBookStack.Screen name="ErrorCreate" component={ErrorCreateScreen} options={{ title: '添加错题' }} />
    </ErrorBookStack.Navigator>
  )
}

// --- Knowledge Stack ---
const KnowledgeStack = createNativeStackNavigator()
function KnowledgeNavigator() {
  return (
    <KnowledgeStack.Navigator>
      <KnowledgeStack.Screen name="KnowledgeGraph" component={KnowledgeGraphScreen} options={{ title: '知识图谱' }} />
    </KnowledgeStack.Navigator>
  )
}

// --- Main Tabs ---
export default function MainTabs() {
  const fetchChildren = useChildStore((s) => s.fetchChildren)

  useEffect(() => {
    fetchChildren()
  }, [])

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textLight,
      }}
    >
      <Tab.Screen
        name="TutorTab"
        component={TutorNavigator}
        options={{
          tabBarLabel: 'AI辅导',
          tabBarIcon: ({ color, size }) => <Icon name="robot" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="HomeworkTab"
        component={HomeworkNavigator}
        options={{
          tabBarLabel: '作业',
          tabBarIcon: ({ color, size }) => <Icon name="camera" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="KnowledgeTab"
        component={KnowledgeNavigator}
        options={{
          tabBarLabel: '图谱',
          tabBarIcon: ({ color, size }) => <Icon name="graph-outline" size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="ErrorBookTab"
        component={ErrorBookNavigator}
        options={{
          tabBarLabel: '错题本',
          tabBarIcon: ({ color, size }) => <Icon name="book-alert" size={size} color={color} />,
        }}
        listeners={({ navigation }) => ({
          tabPress: () => {
            const state = navigation.getState()
            const errorBookRoute = state.routes.find((r: any) => r.name === 'ErrorBookTab')
            const errorBookState = errorBookRoute?.state
            // If currently on a deeper screen (e.g. ErrorDetail), reset to ErrorList
            if (errorBookState && errorBookState.index > 0) {
              navigation.navigate('ErrorBookTab', { screen: 'ErrorList' })
            }
          },
        })}
      />
      <Tab.Screen
        name="ProfileTab"
        component={ProfileScreen}
        options={{
          tabBarLabel: '我的',
          tabBarIcon: ({ color, size }) => <Icon name="account" size={size} color={color} />,
        }}
      />
    </Tab.Navigator>
  )
}