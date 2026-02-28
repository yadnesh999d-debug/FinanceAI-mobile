import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";

import DashboardScreen from "../screens/DashboardScreen";
import TransactionsScreen from "../screens/TransactionsScreen";
import AIChatScreen from "../screens/AIChatScreen";
import SuggestionsScreen from "../screens/SuggestionsScreen";

const Tab = createBottomTabNavigator();

const TAB_CONFIG = [
  {
    name: "Dashboard",
    component: DashboardScreen,
    icon: "pie-chart",
    activeIcon: "pie-chart",
  },
  {
    name: "Transactions",
    component: TransactionsScreen,
    icon: "card-outline",
    activeIcon: "card",
  },
  {
    name: "AI Chat",
    component: AIChatScreen,
    icon: "chatbubble-outline",
    activeIcon: "chatbubble",
  },
  {
    name: "Suggestions",
    component: SuggestionsScreen,
    icon: "bulb-outline",
    activeIcon: "bulb",
  },
];

export default function AppNavigator({ transactions, statementType, allTransactions, onUploadMore }) {
  return (
    <NavigationContainer>
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: "#6366f1",
          tabBarInactiveTintColor: "#9ca3af",
          tabBarStyle: {
            backgroundColor: "#ffffff",
            borderTopColor: "#f3f4f6",
            borderTopWidth: 1,
            paddingBottom: 8,
            paddingTop: 8,
            height: 65,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: "600",
          },
          tabBarIcon: ({ focused, color, size }) => {
            const tab = TAB_CONFIG.find(t => t.name === route.name);
            const iconName = focused ? tab.activeIcon : tab.icon;
            return <Ionicons name={iconName} size={size} color={color} />;
          },
        })}
      >
        {TAB_CONFIG.map(tab => (
          <Tab.Screen
            key={tab.name}
            name={tab.name}
            children={() => (
              <tab.component
                transactions={transactions}
                statementType={statementType}
                allTransactions={allTransactions}
                onUploadMore={onUploadMore}
              />
            )}
          />
        ))}
      </Tab.Navigator>
    </NavigationContainer>
  );
}