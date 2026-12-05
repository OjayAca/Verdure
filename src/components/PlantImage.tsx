import { useState } from 'react';
import { Leaf } from 'lucide-react';

interface PlantImageProps {
  src?: string;
  alt: string;
  title?: string;
  className?: string;
}

export function PlantImage({ src, alt, title, className = 'w-full h-full object-cover' }: PlantImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#ECEFE9] to-[#DFE5DC] text-[#355245] px-4 text-center"
      >
        <Leaf className="w-7 h-7 stroke-[1.5] mb-2 opacity-75" aria-hidden="true" />
        {title && <span className="font-display text-sm font-medium text-[#1F342A]">{title}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
