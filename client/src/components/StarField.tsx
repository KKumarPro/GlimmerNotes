import { useState } from "react";

const createStars = () =>
  Array.from({ length: 60 }, () => {
    const size = 1 + Math.random() ** 3 * 2.5;
    return {
      left: `${Math.random() * 100}%`,
      top: `${Math.random() * 100}%`,
      width: size,
      height: size,
      animationDelay: `${Math.random() * 4}s`,
      animationDuration: `${2.5 + Math.random() * 4}s`,
    };
  });

/** The nebula behind every page. The picture was made with the sky of the 3D scenes. */
export function StarField() {
  const [stars] = useState(createStars);

  return (
    <div aria-hidden className="fixed inset-0 overflow-hidden pointer-events-none z-0">
      <div className="nebula" />
      {stars.map((style, index) => <div key={index} className="star" style={style} />)}
      <div className="nebula-shade" />
    </div>
  );
}
