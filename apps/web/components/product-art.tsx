import type { Product } from "@saffron/core";
export function ProductArt({
  product,
  className = "",
}: {
  product: Product;
  className?: string;
}) {
  if (product.imageUrl)
    return (
      <img
        className={`product-photo ${className}`}
        src={product.imageUrl}
        alt={product.name}
        loading="lazy"
      />
    );
  return (
    <div
      className={`product-art ${product.category === "Face wash" ? "tube-art" : "serum-art"} ${className}`}
      style={
        {
          "--bottle": product.color,
          "--label": product.accent,
        } as React.CSSProperties
      }
      role="img"
      aria-label={`${product.name} packaging illustration`}
    >
      <div className="art-orbit" />
      <div className="bottle">
        <div className="bottle-top" />
        <div className="bottle-body">
          <span className="bottle-brand">
            Saffron<span>Co.</span>
          </span>
          <span className="bottle-line" />
          <strong>{product.label}</strong>
          <span className="bottle-kind">
            {product.category === "Serum" ? "FACE SERUM" : "FACE WASH"}
          </span>
          <span className="bottle-size">{product.size}</span>
        </div>
        <div className="bottle-base" />
      </div>
      <div className="bottle-shadow" />
    </div>
  );
}
