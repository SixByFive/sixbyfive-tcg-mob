// components/common/CardImage.js
//
// Card image that falls back to CardImageFallback (sprite + name + set) when
// there is no uri or the image fails to load. `fallbackUri` is a second picture to
// try first (a variant's own picture falls back to the card's plain one).
// `style` is applied to a wrapping View, so pass the same sizing you would have
// given the <Image>.

import React, { useEffect, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import CardImageFallback from "./CardImageFallback";

export default function CardImage({
  uri,
  fallbackUri,
  name,
  cardId,
  setCode,
  style,
  resizeMode = "contain",
}) {
  const [failed, setFailed] = useState([]);
  const [mini, setMini] = useState(false);

  useEffect(() => setFailed([]), [uri, fallbackUri]);

  const shown = [uri, fallbackUri].find((u) => u && !failed.includes(u)) ?? null;

  return (
    <View
      style={[styles.wrap, style]}
      onLayout={(e) => setMini(e.nativeEvent.layout.width < 90)}
    >
      {shown ? (
        <Image
          key={shown}
          source={{ uri: shown }}
          style={StyleSheet.absoluteFill}
          resizeMode={resizeMode}
          onError={() => setFailed((list) => [...list, shown])}
        />
      ) : (
        <CardImageFallback name={name} cardId={cardId} setCode={setCode} compact={mini} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: "hidden" },
});
