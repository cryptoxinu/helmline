import { type ReactNode, useState } from "react";
import { KeyboardAvoidingView, Modal, ScrollView, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

import { SheetHeader } from "../../components/ui/SheetHeader";

/** A page that slides over the thread, with its one action always in reach of the thumb. */
export function Sheet(props: {
  readonly title: string;
  readonly onClose: () => void;
  /** Stays in place while the text below it scrolls. */
  readonly top?: ReactNode;
  readonly bottom: ReactNode;
  readonly children: ReactNode;
}) {
  const { title, onClose, top, bottom, children } = props;
  const [height, setHeight] = useState<number | null>(null);
  const screen = useWindowDimensions().height;
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* A modal is a window of its own and measures its own safe area. */}
      <SafeAreaProvider
        style={{ flex: 1 }}
        onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
      >
        {/* The colour is outermost, because it shows in the corners around the keyboard. */}
        <View className="flex-1 bg-screen">
          <KeyboardAvoidingView
            behavior="padding"
            // The keyboard is measured on the screen, and this page begins below its top.
            keyboardVerticalOffset={height === null ? 0 : screen - height}
            style={{ flex: 1 }}
          >
            <SheetHeader presentation="inline" title={title} onClose={onClose} />
            {top}
            <ScrollView
              className="flex-1"
              contentContainerClassName="px-5 pt-2 pb-8"
              keyboardDismissMode="interactive"
            >
              {children}
            </ScrollView>
            {bottom === null ? null : (
              <SafeAreaView edges={["bottom"]}>
                <View className="px-5 pt-3 pb-2">{bottom}</View>
              </SafeAreaView>
            )}
          </KeyboardAvoidingView>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}
