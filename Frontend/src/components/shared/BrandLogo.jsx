import React, { useEffect } from "react";
import useAppTheme from "../../hooks/useAppTheme";
import { cn } from "../../utils/cn";

const assets = {
  mark: {
    light: "https://res.cloudinary.com/sfgdruev/image/upload/v1798036905/evolexa-logo-black.png",
    dark: "https://res.cloudinary.com/sfgdruev/image/upload/v1798036906/evolexa-logo-white.png",
  },
  wordmark: {
    light: "https://res.cloudinary.com/sfgdruev/image/upload/v1798212940/evolexa-wordmark-black.png",
    dark: "https://res.cloudinary.com/sfgdruev/image/upload/v1798212941/evolexa-wordmark-white.png",
  },
};

const preloaded = new Set();

export default function BrandLogo({
  variant = "mark",
  className = "h-8 w-8",
  alt = "Evolexa",
}) {
  const { theme } = useAppTheme();
  const isWordmark = variant === "wordmark";
  const bucket = assets[isWordmark ? "wordmark" : "mark"];
  const src = bucket[theme === "light" ? "light" : "dark"];

  // Preload alternate theme asset once so Dark <-> Light toggles never flash blank
  useEffect(() => {
    const altSrc = theme === "light" ? bucket.dark : bucket.light;
    if (!preloaded.has(altSrc) && typeof Image !== "undefined") {
      preloaded.add(altSrc);
      const img = new Image();
      img.src = altSrc;
    }
  }, [bucket, theme]);

  if (isWordmark) {
    // 2048x512 transparent canvas with ink bounds centered inside x=254..1794, y=116..396 (1540x280 => 11:2).
    // Tight CSS frame removes transparent edge padding so alignment, height, and focus rings match the visible ink.
    return (
      <span
        className={cn(
          "relative inline-block aspect-[11/2] overflow-hidden shrink-0 select-none align-middle",
          className
        )}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="absolute max-w-none w-[132.987%] h-[182.857%] -left-[16.494%] -top-[41.429%] pointer-events-none select-none"
        />
      </span>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={cn("object-contain shrink-0 select-none", className)}
    />
  );
}
