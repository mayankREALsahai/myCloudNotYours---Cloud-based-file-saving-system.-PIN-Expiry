import { useColorScheme } from "react-native";

const light = {
  dark: false,
  bg: "#fafafa",
  card: "#ffffff",
  border: "#e4e4e7",
  text: "#18181b",
  muted: "#71717a",
  input: "#ffffff",
  chip: "#f4f4f5",
  primary: "#18181b",
  primaryText: "#ffffff",
  danger: "#dc2626",
  link: "#2563eb",
};

const dark: typeof light = {
  dark: true,
  bg: "#09090b",
  card: "#18181b",
  border: "#27272a",
  text: "#f4f4f5",
  muted: "#a1a1aa",
  input: "#09090b",
  chip: "#27272a",
  primary: "#f4f4f5",
  primaryText: "#18181b",
  danger: "#f87171",
  link: "#60a5fa",
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === "dark" ? dark : light;
}
