import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  products as samples,
  money,
  quote,
  validateCustomer,
  defaultSettings,
  countries,
  addressRules,
  canDeliver,
  type Product,
  type CartLine,
  type Customer,
} from "@saffron/core";
const API = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "");
function Bottle({
  product,
  large = false,
}: {
  product: Product;
  large?: boolean;
}) {
  return (
    <View
      style={[
        s.art,
        large && { height: 270 },
        {
          backgroundColor:
            product.category === "Face wash" ? "#eee7d8" : "#e8ebdf",
        },
      ]}
    >
      <View
        style={[
          s.bottle,
          product.category === "Face wash" && { height: 155, width: 75 },
          { backgroundColor: product.color },
        ]}
      >
        <View style={product.category === "Serum" ? s.dropper : s.tubeCap} />
        <Text style={[s.bottleBrand, { color: product.accent }]}>
          Saffron{`\n`}Co.
        </Text>
        <Text style={[s.bottleLabel, { color: product.accent }]}>
          {product.label}
        </Text>
        <Text style={s.bottleSize}>{product.size}</Text>
      </View>
    </View>
  );
}
export default function App() {
  const [products, setProducts] = useState<Product[]>(samples),
    [cart, setCart] = useState<CartLine[]>([]),
    [tab, setTab] = useState<"Shop" | "Bag" | "Checkout">("Shop"),
    [category, setCategory] = useState("All"),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<Product | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [customer, setCustomer] = useState<Customer>({
      country: "",
      region: "",
      postalCode: "",
      addressLine2: "",
      name: "",
      email: "",
      phone: "",
      address: "",
      city: "",
    }),
    [confirmation, setConfirmation] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [settings, setSettings] = useState(defaultSettings),
    [mode, setMode] = useState("coming-soon");
  const [cartReady, setCartReady] = useState(false);
  useEffect(() => {
    void AsyncStorage.getItem("saffron-bag")
      .then((raw) => {
        if (raw) {
          const saved = JSON.parse(raw);
          if (Array.isArray(saved))
            setCart(
              saved.filter(
                (l: CartLine, i: number, a: CartLine[]) =>
                  l &&
                  typeof l.productId === "string" &&
                  Number.isInteger(l.quantity) &&
                  l.quantity > 0 &&
                  l.quantity <= 10 &&
                  a.findIndex((x) => x.productId === l.productId) === i,
              ),
            );
        }
      })
      .catch(() => {})
      .finally(() => setCartReady(true));
  }, []);
  useEffect(() => {
    if (cartReady)
      void AsyncStorage.setItem("saffron-bag", JSON.stringify(cart)).catch(
        () => {},
      );
  }, [cart, cartReady]);
  const attempt = React.useRef({ signature: "", key: "" });
  async function refresh() {
    if (!API) return;
    try {
      const response = await fetch(`${API}/api/catalog`);
      if (!response.ok) throw new Error();
      const data = await response.json();
      setProducts(data.products);
      setSettings(data.settings);
      setMode(data.mode);
    } catch {
      setMode("coming-soon");
      setNotice("Connection unavailable. Ordering is temporarily paused.");
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const count = cart.reduce((n, l) => n + l.quantity, 0);
  const visible = products.filter(
    (p) =>
      (category === "All" || p.category === category) &&
      p.name.toLowerCase().includes(search.toLowerCase()),
  );
  const totals = useMemo(() => {
    try {
      return cart.length ? quote(cart, products, settings) : null;
    } catch {
      return null;
    }
  }, [cart, products, settings]);
  function add(product: Product) {
    if (!cartReady) return;
    setConfirmation("");
    const quantity =
      cart.find((l) => l.productId === product.id)?.quantity || 0;
    if (quantity >= Math.min(product.stock, 10)) {
      Alert.alert(
        "Available quantity",
        "You have reached the available quantity.",
      );
      return;
    }
    setCart((old) =>
      old.some((l) => l.productId === product.id)
        ? old.map((l) =>
            l.productId === product.id
              ? { ...l, quantity: Math.min(l.quantity + 1, product.stock, 10) }
              : l,
          )
        : [...old, { productId: product.id, quantity: 1 }],
    );
    setNotice(`${product.name} added to your bag.`);
  }
  function change(id: string, delta: number) {
    const product = products.find((p) => p.id === id);
    setCart((old) =>
      old
        .map((l) =>
          l.productId === id
            ? {
                ...l,
                quantity: Math.min(10, product?.stock || 0, l.quantity + delta),
              }
            : l,
        )
        .filter((l) => l.quantity > 0),
    );
  }
  async function checkout() {
    if (busy) return;
    if (!API || mode === "coming-soon" || !canDeliver(customer.country)) {
      setError("Ordering is not available yet.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const valid = validateCustomer(customer);
      quote(cart, products, settings);
      const signature = JSON.stringify({ customer: valid, lines: cart });
      if (attempt.current.signature !== signature)
        attempt.current = {
          signature,
          key: `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`,
        };
      const response = await fetch(`${API}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: valid,
          lines: cart,
          expectedTotal: quote(cart, products, settings).total,
          idempotencyKey: attempt.current.key,
        }),
      });
      const body = await response.json();
      if (!response.ok)
        throw new Error(body.error || "Unable to place your order.");
      setConfirmation(body.reference);
      setTrackingUrl(
        body.trackingToken
          ? `${API}/track#${body.reference}:${body.trackingToken}`
          : "",
      );
      setCart([]);
      setTab("Bag");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const button = (label: string, action: () => void, disabled = false) => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={action}
      style={[s.button, disabled && { opacity: 0.5 }]}
    >
      <Text style={s.buttonText}>{label}</Text>
    </Pressable>
  );
  return (
    <SafeAreaView style={s.screen}>
      <StatusBar style="dark" />
      <View style={s.banner}>
        <Text style={s.bannerText}>SMALL RITUALS. EVERYDAY JOY.</Text>
      </View>
      <View style={s.header}>
        <Text style={s.logo}>
          Saffron <Text style={s.italic}>Co.</Text>
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Open bag with ${count} items`}
          onPress={() => setTab("Bag")}
        >
          <Text style={s.bagLink}>Bag ({count})</Text>
        </Pressable>
      </View>
      {!!notice && (
        <Pressable onPress={() => setNotice("")}>
          <Text accessibilityRole="alert" style={s.notice}>
            {notice} ×
          </Text>
        </Pressable>
      )}
      {tab === "Shop" ? (
        <FlatList
          data={visible}
          numColumns={2}
          keyExtractor={(p) => p.id}
          contentContainerStyle={s.list}
          columnWrapperStyle={{ gap: 14 }}
          ListHeaderComponent={
            <>
              <Text style={s.eyebrow}>SMALL RITUALS. EVERYDAY JOY.</Text>
              <Text style={s.title}>
                A little care.{`\n`}A little <Text style={s.italic}>you.</Text>
              </Text>
              <Text style={s.intro}>
                Face washes and serums for your everyday ritual. A first look at
                Saffron Co.
              </Text>
              <TextInput
                accessibilityLabel="Search products"
                style={s.input}
                placeholder="Find your everyday essential"
                value={search}
                onChangeText={setSearch}
              />
              <View style={s.filters}>
                {["All", "Face wash", "Serum"].map((c) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: c === category }}
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[s.filter, c === category && s.activeFilter]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        color: c === category ? "#fffaf0" : "#393b2e",
                      }}
                    >
                      {c}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          }
          ListEmptyComponent={
            <Text style={s.intro}>No products match your search.</Text>
          }
          renderItem={({ item }) => (
            <View style={s.card}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`View ${item.name}`}
                onPress={() => setSelected(item)}
              >
                <Bottle product={item} />
                <Text style={s.small}>
                  {item.category} · {item.size}
                </Text>
                <Text style={s.productName}>{item.name}</Text>
              </Pressable>
              <Text style={s.price}>{money(item.price)}</Text>
              <Pressable
                accessibilityRole="button"
                disabled={!item.stock || !cartReady}
                onPress={() => add(item)}
                style={s.addButton}
              >
                <Text style={s.addText}>
                  {item.stock ? "Add to bag +" : "Unavailable"}
                </Text>
              </Pressable>
            </View>
          )}
        />
      ) : tab === "Bag" ? (
        <ScrollView contentContainerStyle={s.content}>
          {confirmation ? (
            <View>
              <Text style={s.eyebrow}>YOUR ORDER</Text>
              <Text style={s.title}>Thank you for{`\n`}choosing us.</Text>
              <Text style={s.intro}>
                Order {confirmation} has been received.
                {mode === "development"
                  ? " Development order: no delivery will be arranged."
                  : ""}
              </Text>
            </View>
          ) : (
            <Text style={s.title}>Your little{`\n`}collection.</Text>
          )}
          {!cart.length ? (
            <>
              {!!trackingUrl &&
                button(
                  "Track your order",
                  () => void Linking.openURL(trackingUrl),
                )}
              <Text style={s.intro}>
                {confirmation
                  ? "Ready for another look?"
                  : "Your bag is waiting for an everyday essential."}
              </Text>
              {button("Explore the collection", () => setTab("Shop"))}
            </>
          ) : (
            <>
              {cart.map((line) => {
                const p = products.find((p) => p.id === line.productId);
                if (!p) return null;
                return (
                  <View style={s.cartRow} key={line.productId}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.productName}>{p.name}</Text>
                      <Text style={s.small}>
                        {money(p.price)} · {p.size}
                      </Text>
                    </View>
                    <View style={s.quantity}>
                      <Pressable
                        accessibilityLabel={`Decrease ${p.name}`}
                        onPress={() => change(p.id, -1)}
                      >
                        <Text style={s.quantityButton}>−</Text>
                      </Pressable>
                      <Text>{line.quantity}</Text>
                      <Pressable
                        accessibilityLabel={`Increase ${p.name}`}
                        onPress={() => change(p.id, 1)}
                      >
                        <Text style={s.quantityButton}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
              {totals ? (
                <View style={s.summary}>
                  <Text style={s.summaryText}>
                    Subtotal <Text>{money(totals.subtotal)}</Text>
                  </Text>
                  <Text style={s.summaryText}>
                    Delivery{" "}
                    {totals.shipping ? money(totals.shipping) : "Complimentary"}
                  </Text>
                  <Text style={s.productName}>Total {money(totals.total)}</Text>
                </View>
              ) : (
                <Text style={s.error}>
                  Stock has changed. Reduce quantities or remove unavailable
                  items.
                </Text>
              )}
              <Text style={s.intro}>
                {mode === "development"
                  ? "Development checkout. Use fictional details."
                  : mode === "live"
                    ? "Cash on delivery available."
                    : "Ordering opens soon."}
              </Text>
              {button(
                "Continue to checkout",
                () => setTab("Checkout"),
                !totals || !API || mode === "coming-soon",
              )}
            </>
          )}
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={s.content}
          >
            <Text style={s.title}>Make it yours.</Text>
            <Text style={s.intro}>Guest checkout · Pakistan.</Text>
            <Text style={s.fieldLabel}>Select country</Text>
            <View style={[s.filters, { flexWrap: "wrap" }]}>
              {countries.map((c) => (
                <Pressable
                  key={c.code}
                  accessibilityRole="button"
                  accessibilityState={{ selected: customer.country === c.code }}
                  style={[
                    s.filter,
                    customer.country === c.code && s.activeFilter,
                  ]}
                  onPress={() =>
                    setCustomer({
                      ...customer,
                      country: c.code,
                      region: "",
                      postalCode: "",
                      address: "",
                      addressLine2: "",
                      city: "",
                    })
                  }
                >
                  <Text
                    style={{
                      color: customer.country === c.code ? "white" : "#393b2e",
                    }}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            {!!customer.country && !canDeliver(customer.country) && (
              <Text style={s.error}>
                Delivery is currently available in Pakistan only.
              </Text>
            )}
            {!!customer.country &&
              (
                [
                  "address",
                  "addressLine2",
                  "city",
                  "region",
                  ...(addressRules(customer.country)?.postal
                    ? ["postalCode" as const]
                    : []),
                  "name",
                  "email",
                  "phone",
                ] as const
              ).map((key) => (
                <View key={key}>
                  <Text style={s.fieldLabel}>
                    {
                      {
                        name: "Full name",
                        email: "Email address",
                        phone: "Mobile number",
                        city: "City",
                        address: "Street address",
                        addressLine2: "Apartment / building (optional)",
                        region:
                          addressRules(customer.country)?.region || "Region",
                        postalCode:
                          addressRules(customer.country)?.postal ||
                          "Postal code",
                      }[key]
                    }
                  </Text>
                  <TextInput
                    accessibilityLabel={key}
                    style={s.input}
                    value={customer[key]}
                    onChangeText={(value) => {
                      attempt.current.signature = "";
                      setCustomer({ ...customer, [key]: value });
                    }}
                    keyboardType={
                      key === "email"
                        ? "email-address"
                        : key === "phone"
                          ? "phone-pad"
                          : "default"
                    }
                    autoCapitalize={key === "email" ? "none" : "sentences"}
                    maxLength={
                      key === "address" ? 300 : key === "email" ? 254 : 80
                    }
                  />
                </View>
              ))}
            <View style={s.summary}>
              <Text style={s.productName}>Cash on delivery</Text>
              <Text style={s.small}>Pay when your order arrives.</Text>
              <Text style={s.price}>Total {money(totals?.total || 0)}</Text>
            </View>
            {!!error && (
              <Text accessibilityRole="alert" style={s.error}>
                {error}
              </Text>
            )}
            {busy ? (
              <ActivityIndicator color="#9f4e2e" />
            ) : (
              button("Place order", () => void checkout(), !totals)
            )}
            {!!API &&
              button(
                "Read store policies",
                () => void Linking.openURL(`${API}/policies`),
              )}
            <Text style={s.small}>
              {mode === "development"
                ? "Development order. No fulfilment."
                : "By ordering, you agree to the store policies."}
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      {!!API && (
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(`${API}/account`)}
        >
          <Text style={[s.bagLink, { textAlign: "center" }]}>
            Sign in / Create account ↗
          </Text>
        </Pressable>
      )}
      <View style={s.bottomNav}>
        {(["Shop", "Bag"] as const).map((t) => (
          <Pressable
            key={t}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === t }}
            onPress={() => setTab(t)}
            style={s.bottomTab}
          >
            <Text style={[s.bottomText, tab === t && { color: "#9f4e2e" }]}>
              {t === "Shop" ? "The collection" : `Your bag (${count})`}
            </Text>
          </Pressable>
        ))}
        {API && (
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(`${API}/about`)}
            style={s.bottomTab}
          >
            <Text style={s.bottomText}>Our story ↗</Text>
          </Pressable>
        )}
      </View>
      <Modal
        visible={!!selected}
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <SafeAreaView style={s.screen}>
          <ScrollView contentContainerStyle={s.content}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setSelected(null)}
            >
              <Text style={s.bagLink}>← Back to collection</Text>
            </Pressable>
            {selected && (
              <>
                <Bottle product={selected} large />
                <Text style={s.eyebrow}>
                  {selected.category} · {selected.size}
                </Text>
                <Text style={[s.title, { fontSize: 38 }]}>{selected.name}</Text>
                <Text style={s.price}>{money(selected.price)}</Text>
                <Text style={s.intro}>{selected.detail}</Text>
                <Text style={s.small}>
                  {selected.approved
                    ? `${selected.ingredients}\n${selected.directions}\n${selected.warnings}`
                    : ""}
                </Text>
                {button(
                  "Add to your bag +",
                  () => {
                    add(selected);
                    setSelected(null);
                  },
                  !selected.stock,
                )}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#faf7f0" },
  banner: { backgroundColor: "#e9ddc6", padding: 10 },
  bannerText: {
    fontSize: 8,
    letterSpacing: 1,
    textAlign: "center",
    color: "#393b2e",
  },
  header: {
    padding: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logo: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontSize: 32,
    color: "#393b2e",
  },
  italic: { fontStyle: "italic", color: "#9f4e2e" },
  bagLink: { fontSize: 12, color: "#393b2e", padding: 8 },
  list: { padding: 20, paddingBottom: 40 },
  content: { padding: 24, gap: 14, paddingBottom: 50 },
  eyebrow: {
    fontSize: 9,
    letterSpacing: 2,
    color: "#747467",
    marginTop: 20,
    marginBottom: 17,
  },
  title: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontSize: 50,
    lineHeight: 54,
    color: "#393b2e",
    letterSpacing: -1.5,
  },
  intro: { fontSize: 13, lineHeight: 23, color: "#747467", marginVertical: 18 },
  input: {
    borderWidth: 1,
    borderColor: "#d8d4c5",
    padding: 14,
    backgroundColor: "#fffdf7",
    borderRadius: 3,
    color: "#393b2e",
    fontSize: 15,
    marginVertical: 8,
  },
  filters: { flexDirection: "row", gap: 8, marginVertical: 20 },
  filter: {
    borderWidth: 1,
    borderColor: "#ddd7c6",
    borderRadius: 30,
    paddingHorizontal: 19,
    paddingVertical: 10,
  },
  activeFilter: { backgroundColor: "#393b2e", borderColor: "#393b2e" },
  card: { flex: 1, maxWidth: "48%", marginBottom: 27 },
  art: {
    height: 210,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
    overflow: "hidden",
  },
  bottle: {
    height: 120,
    width: 72,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 30,
    transform: [{ rotate: "-6deg" }],
    boxShadow: "8px 12px 14px #393b2e20",
  },
  dropper: {
    position: "absolute",
    top: -32,
    height: 36,
    width: 31,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    backgroundColor: "#514c3f",
  },
  tubeCap: {
    position: "absolute",
    bottom: -18,
    height: 24,
    width: 58,
    borderRadius: 4,
    backgroundColor: "#e5d9bd",
  },
  bottleBrand: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontSize: 17,
    textAlign: "center",
    lineHeight: 16,
  },
  bottleLabel: {
    fontSize: 5,
    letterSpacing: 0.6,
    marginTop: 16,
    textAlign: "center",
  },
  bottleSize: { fontSize: 4, marginTop: 13, color: "#605645" },
  small: { fontSize: 10, color: "#747467", lineHeight: 18 },
  productName: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontSize: 20,
    color: "#393b2e",
    marginVertical: 6,
  },
  price: { fontSize: 12, color: "#393b2e", marginVertical: 9 },
  addButton: {
    borderWidth: 1,
    borderColor: "#c9c5b7",
    padding: 10,
    marginTop: 7,
  },
  addText: { fontSize: 10, textAlign: "center", color: "#393b2e" },
  button: {
    backgroundColor: "#393b2e",
    padding: 17,
    alignItems: "center",
    marginVertical: 13,
  },
  buttonText: { fontSize: 12, color: "#fffaf0" },
  notice: {
    backgroundColor: "#eee5d2",
    padding: 12,
    fontSize: 10,
    color: "#514737",
    textAlign: "center",
  },
  cartRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#ddd7c6",
    paddingVertical: 18,
  },
  quantity: { flexDirection: "row", alignItems: "center", gap: 13 },
  quantityButton: { padding: 8, fontSize: 20, color: "#393b2e" },
  summary: {
    backgroundColor: "#ede8db",
    padding: 20,
    gap: 10,
    marginVertical: 15,
  },
  summaryText: { fontSize: 12, color: "#393b2e" },
  bottomNav: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#ddd7c6",
    paddingVertical: 8,
    backgroundColor: "#faf7f0",
  },
  bottomTab: { flex: 1, padding: 14, alignItems: "center" },
  bottomText: { fontSize: 11, color: "#393b2e" },
  fieldLabel: { fontSize: 11, color: "#393b2e" },
  error: {
    color: "#8a3825",
    backgroundColor: "#f2e2d8",
    fontSize: 12,
    padding: 14,
    lineHeight: 21,
  },
});
