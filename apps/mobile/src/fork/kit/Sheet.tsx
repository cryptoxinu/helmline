import type { ReactNode } from "react";
import { Modal, ScrollView, View } from "react-native";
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
  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {/* A modal is a window of its own and measures its own safe area. */}
      <SafeAreaProvider style={{ flex: 1 }}>
        <View className="flex-1 bg-screen">
          <SheetHeader presentation="inline" title={title} onClose={onClose} />
          {top}
          <ScrollView className="flex-1" contentContainerClassName="px-5 pt-2 pb-8">
            {children}
          </ScrollView>
          {bottom === null ? null : (
            <SafeAreaView edges={["bottom"]}>
              <View className="px-5 pt-3 pb-2">{bottom}</View>
            </SafeAreaView>
          )}
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}
