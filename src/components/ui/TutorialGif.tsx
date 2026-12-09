"use client";
import { useState } from "react";
import { useReducedMotion } from "@/lib/hooks";
import { Icon } from "./Icon";

const GIF_W = 320, GIF_H = 693, VERSION = 3;

export function TutorialGif({ name, alt, className }: { name: string; alt: string; className?: string }) {
  const calm = useReducedMotion();
  const [paused, setPaused] = useState<boolean | null>(null);
  const still = paused ?? calm;
  return (
    <figure className={`tgif${className ? " " + className : ""}`}>
      <img key={still ? "still" : "moving"} src={`/tutorial/${name}.${still ? "png" : "gif"}?v=${VERSION}`} alt={alt} width={GIF_W} height={GIF_H} decoding="async" />
      <button type="button" className="tgif-btn" onClick={() => setPaused(!still)} aria-label={still ? "Play the animation" : "Pause the animation"}>
        <Icon name={still ? "play" : "pause"} size={16} />
      </button>
    </figure>
  );
}
