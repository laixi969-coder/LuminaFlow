import { studioImages, studioImageUrl, type StudioImageKey } from "@/data/studioImages";

interface StudioImageProps {
  image: StudioImageKey;
  className?: string;
  sizes?: string;
  eager?: boolean;
}

export function StudioImage({
  image,
  className,
  sizes = "(min-width: 1280px) 350px, (min-width: 640px) 44vw, 100vw",
  eager = false,
}: StudioImageProps) {
  return (
    <img
      src={studioImageUrl(image)}
      srcSet={`${studioImageUrl(image, true)} 480w, ${studioImageUrl(image)} 1200w`}
      sizes={sizes}
      width={1200}
      height={800}
      alt={studioImages[image]}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={className}
    />
  );
}
