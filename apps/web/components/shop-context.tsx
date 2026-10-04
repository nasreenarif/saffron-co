"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import {
  products as seed,
  defaultSettings,
  type StoreSettings,
  type Product,
  type CartLine,
} from "@saffron/core";
type Shop = {
  settings: StoreSettings;
  mode: string;
  products: Product[];
  cart: CartLine[];
  ready: boolean;
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  add: (id: string) => void;
  setQuantity: (id: string, quantity: number) => void;
  clear: () => void;
  refresh: () => Promise<void>;
  notice: string;
};
const Context = createContext<Shop | null>(null);
export function ShopProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(defaultSettings),
    [mode, setMode] = useState("coming-soon");
  const [products, setProducts] = useState(seed),
    [cart, setCart] = useState<CartLine[]>([]),
    [ready, setReady] = useState(false),
    [cartOpen, setCartOpen] = useState(false),
    [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/catalog", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        setProducts(data.products);
        setSettings(data.settings);
        setMode(data.mode);
      } else {
        setProducts([]);
        setMode("coming-soon");
        setNotice(
          "The collection is temporarily unavailable. Please try again.",
        );
      }
    } catch {
      setMode("coming-soon");
      setNotice("Connection unavailable. Ordering is temporarily paused.");
    }
  }, []);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("saffron-bag") || "[]");
      if (Array.isArray(stored))
        setCart(
          stored
            .filter(
              (l: CartLine) =>
                l &&
                typeof l.productId === "string" &&
                Number.isInteger(l.quantity) &&
                l.quantity > 0 &&
                l.quantity <= 10,
            )
            .filter(
              (l: CartLine, i: number, a: CartLine[]) =>
                a.findIndex((p) => p.productId === l.productId) === i,
            ),
        );
    } catch {}
    setReady(true);
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem("saffron-bag", JSON.stringify(cart));
      } catch {}
  }, [cart, ready]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  function add(id: string) {
    const product = products.find((p) => p.id === id);
    const current = cart.find((l) => l.productId === id)?.quantity || 0;
    if (!product || current >= Math.min(product.stock, 10)) {
      setNotice("You have reached the available quantity.");
      return;
    }
    setCart((old) =>
      old.some((l) => l.productId === id)
        ? old.map((l) =>
            l.productId === id
              ? { ...l, quantity: Math.min(l.quantity + 1, product.stock, 10) }
              : l,
          )
        : [...old, { productId: id, quantity: 1 }],
    );
    setNotice(`${product.name} added to your bag.`);
  }
  function setQuantity(id: string, quantity: number) {
    if (!Number.isInteger(quantity)) return;
    const product = products.find((p) => p.id === id);
    setCart((old) =>
      quantity <= 0
        ? old.filter((l) => l.productId !== id)
        : old
            .map((l) =>
              l.productId === id
                ? {
                    ...l,
                    quantity: Math.min(quantity, 10, product?.stock || 0),
                  }
                : l,
            )
            .filter((l) => l.quantity > 0),
    );
  }
  return (
    <Context.Provider
      value={{
        settings,
        mode,
        products,
        cart,
        ready,
        cartOpen,
        setCartOpen,
        add,
        setQuantity,
        clear: () => setCart([]),
        refresh,
        notice,
      }}
    >
      {children}
      <div className={`toast ${notice ? "visible" : ""}`} role="status">
        {notice}
      </div>
    </Context.Provider>
  );
}
export function useShop() {
  const shop = useContext(Context);
  if (!shop) throw new Error("Missing shop provider");
  return shop;
}
