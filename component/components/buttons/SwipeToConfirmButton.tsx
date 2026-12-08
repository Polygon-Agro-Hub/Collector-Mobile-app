import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";

interface SwipeToConfirmButtonProps {
  label: string;
  onSwipeComplete: () => void;
  onSwipeStart?: () => void;
  onSwipeEnd?: () => void;
  disabled?: boolean;
}

const BUTTON_HEIGHT = 50;
const CONTAINER_PADDING = 4;
const THUMB_SIZE = 40;
const COMPLETE_THRESHOLD = 0.65;

const SwipeToConfirmButton: React.FC<SwipeToConfirmButtonProps> = ({
  label,
  onSwipeComplete,
  onSwipeStart,
  onSwipeEnd,
  disabled = false,
}) => {
  const translateX = useRef(new Animated.Value(0)).current;
  const maxSlideRef = useRef(0);
  const [containerWidth, setContainerWidth] = useState(0);

  const onSwipeCompleteRef = useRef(onSwipeComplete);
  const onSwipeStartRef = useRef(onSwipeStart);
  const onSwipeEndRef = useRef(onSwipeEnd);
  const disabledRef = useRef(disabled);

  useEffect(() => {
    onSwipeCompleteRef.current = onSwipeComplete;
  }, [onSwipeComplete]);

  useEffect(() => {
    onSwipeStartRef.current = onSwipeStart;
  }, [onSwipeStart]);

  useEffect(() => {
    onSwipeEndRef.current = onSwipeEnd;
  }, [onSwipeEnd]);

  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  const resetThumb = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: false,
      bounciness: 6,
      speed: 14,
    }).start();
  };

  const nudgeThumb = () => {
    Animated.sequence([
      Animated.timing(translateX, {
        toValue: 14,
        duration: 110,
        useNativeDriver: false,
      }),
      Animated.spring(translateX, {
        toValue: 0,
        useNativeDriver: false,
        bounciness: 8,
        speed: 16,
      }),
    ]).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: (_, gestureState) =>
        !disabledRef.current &&
        Math.abs(gestureState.dx) > 4 &&
        Math.abs(gestureState.dx) > Math.abs(gestureState.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        onSwipeStartRef.current?.();
      },
      onPanResponderMove: (_, gestureState) => {
        if (disabledRef.current) return;
        const maxSlide = maxSlideRef.current;
        const clampedX = Math.max(0, Math.min(gestureState.dx, maxSlide));
        translateX.setValue(clampedX);
      },
      onPanResponderRelease: (_, gestureState) => {
        onSwipeEndRef.current?.();
        if (disabledRef.current) {
          resetThumb();
          return;
        }

        const maxSlide = maxSlideRef.current;
        if (maxSlide > 0 && gestureState.dx >= maxSlide * COMPLETE_THRESHOLD) {
          Animated.timing(translateX, {
            toValue: maxSlide,
            duration: 110,
            useNativeDriver: false,
          }).start(() => {
            onSwipeCompleteRef.current?.();
            setTimeout(() => {
              resetThumb();
            }, 250);
          });
        } else if (Math.abs(gestureState.dx) < 6) {
          nudgeThumb();
        } else {
          resetThumb();
        }
      },
      onPanResponderTerminate: () => {
        onSwipeEndRef.current?.();
        resetThumb();
      },
    })
  ).current;

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    setContainerWidth(width);
    maxSlideRef.current = Math.max(width - THUMB_SIZE - CONTAINER_PADDING * 2, 0);
  };

  const maxSlide = Math.max(containerWidth - THUMB_SIZE - CONTAINER_PADDING * 2, 1);

  const labelOpacity = translateX.interpolate({
    inputRange: [0, maxSlide * 0.6],
    outputRange: [1, 0.15],
    extrapolate: "clamp",
  });

  const fillWidth = Animated.add(translateX, THUMB_SIZE + CONTAINER_PADDING);

  return (
    <View
      onLayout={handleLayout}
      style={[styles.container, disabled && { opacity: 0.6 }]}
      {...panResponder.panHandlers}
    >
      {/* Subtle swipe progress fill */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.progressFill,
          {
            width: fillWidth,
          },
        ]}
      />

      {/* Centered Label */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.labelWrapper,
          {
            opacity: labelOpacity,
          },
        ]}
      >
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
          allowFontScaling={false}
          style={styles.label}
        >
          {label}
        </Text>
      </Animated.View>

      {/* Draggable Red Circle Thumb */}
      <Animated.View
        style={[
          styles.thumb,
          {
            transform: [{ translateX }],
          },
        ]}
      >
        <MaterialIcons name="logout" size={20} color="#FFFFFF" />
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: "100%",
    height: BUTTON_HEIGHT,
    borderRadius: BUTTON_HEIGHT / 2,
    borderWidth: 1,
    borderColor: "#E28A94",
    backgroundColor: "#fdfafaff",
    padding: CONTAINER_PADDING,
    justifyContent: "center",
    overflow: "hidden",
    position: "relative",
  },
  progressFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(233, 18, 51, 0.12)",
    borderRadius: BUTTON_HEIGHT / 2,
  },
  labelWrapper: {
    position: "absolute",
    left: THUMB_SIZE + CONTAINER_PADDING * 2,
    right: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    color: "#111827",
    fontSize: 13.5,
    fontWeight: "700",
    textAlign: "center",
    includeFontPadding: false,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: "#E91233",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#E91233",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
});

export default SwipeToConfirmButton;
