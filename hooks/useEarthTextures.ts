"use client";

import { useEffect, useRef, useState } from "react";
import { useThree } from "@react-three/fiber";
import { recommendedMaxAnisotropy, type EarthQuality } from "@/lib/rendering/renderingQuality";
import { loadEarthTextures, type EarthTextureSet } from "@/lib/rendering/textureManager";

/**
 * Load the texture tier for a quality level inside the R3F canvas.
 *
 * The current texture set stays active while a new tier loads (progressive
 * swap). Once the new tier is ready the old textures are disposed. Unmounting
 * disposes the active set. If a tier fails to load, the previous set remains
 * usable and the error is reported to the console.
 */
export function useEarthTextures(quality: EarthQuality): EarthTextureSet | null {
  const gl = useThree((state) => state.gl);
  const maxAnisotropy = recommendedMaxAnisotropy(quality, gl.capabilities.getMaxAnisotropy());
  const [textureSet, setTextureSet] = useState<EarthTextureSet | null>(null);
  const activeRef = useRef<EarthTextureSet | null>(null);

  useEffect(() => {
    return () => {
      activeRef.current?.dispose();
      activeRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadEarthTextures(quality, { maxAnisotropy })
      .then((next) => {
        if (cancelled) {
          next.dispose();
          return;
        }
        const previous = activeRef.current;
        activeRef.current = next;
        setTextureSet(next);
        previous?.dispose();
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error("Earth texture loading failed", error);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [quality, maxAnisotropy]);

  return textureSet;
}
