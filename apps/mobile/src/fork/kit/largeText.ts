import { useWindowDimensions } from "react-native";

/** From here on, what stands side by side goes one below the other. */
const LARGE = 1.5;

/** Whether the person chose one of iOS's large text sizes. */
export const useHasLargeText = (): boolean => useWindowDimensions().fontScale >= LARGE;
