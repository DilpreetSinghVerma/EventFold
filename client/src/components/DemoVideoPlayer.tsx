import { useState } from "react";
import { Play } from "lucide-react";

interface DemoVideoPlayerProps {
  videoId?: string;
  title?: string;
  badgeText?: string;
  subtitleText?: string;
  autoPlay?: boolean;
  className?: string;
}

/**
 * Click-to-play YouTube embed facade using youtube-nocookie.com so landing pages
 * avoid loading heavy third-party YouTube scripts until the visitor presses play.
 */
export function DemoVideoPlayer({
  videoId = "tj3D99ivEjg",
  title = "EventFold Studio — How to Create a 3D Digital Album",
  badgeText = "Video Walkthrough",
  subtitleText = "Watch how to create & share a 3D album",
  autoPlay = false,
  className = "",
}: DemoVideoPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [thumbSrc, setThumbSrc] = useState(
    `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`
  );

  return (
    <div
      className={`relative w-full aspect-video rounded-[1.75rem] overflow-hidden bg-[#08080a] border border-white/10 shadow-[0_0_80px_rgba(139,92,246,0.12)] ${className}`}
    >
      {isPlaying ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          className="w-full h-full border-0"
        />
      ) : (
        <button
          type="button"
          onClick={() => setIsPlaying(true)}
          aria-label={title}
          className="group relative w-full h-full flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <img
            src={thumbSrc}
            alt={title}
            loading="lazy"
            onError={() => {
              const fallback = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
              if (thumbSrc !== fallback) setThumbSrc(fallback);
            }}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-105 opacity-75 group-hover:opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/40" />

          <div className="relative z-10 flex flex-col items-center gap-4 px-4 text-center">
            <div className="w-16 h-16 md:w-20 md:h-20 rounded-full bg-primary/90 group-hover:bg-primary text-white flex items-center justify-center shadow-[0_0_40px_rgba(139,92,246,0.6)] group-hover:scale-110 transition-all duration-300 border border-white/20">
              <Play className="w-7 h-7 md:w-8 md:h-8 fill-current ml-1" />
            </div>
            <div className="space-y-1">
              <span className="inline-block px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[10px] font-black uppercase tracking-[0.25em] text-[#FF9933]">
                {badgeText}
              </span>
              <p className="text-sm md:text-base font-bold text-white drop-shadow">
                {subtitleText}
              </p>
            </div>
          </div>
        </button>
      )}
    </div>
  );
}
