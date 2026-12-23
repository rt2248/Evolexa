import React from "react";
import useAppTheme from "../../hooks/useAppTheme";

const logos = {
  light: "https://res.cloudinary.com/sfgdruev/image/upload/v1798036905/evolexa-logo-black.png",
  dark: "https://res.cloudinary.com/sfgdruev/image/upload/v1798036906/evolexa-logo-white.png",
};

export default function BrandLogo({ className = "h-8 w-8" }) {
  const { theme } = useAppTheme();
  return <img src={logos[theme]} alt="Evolexa" className={`object-contain shrink-0 ${className}`} />;
}
