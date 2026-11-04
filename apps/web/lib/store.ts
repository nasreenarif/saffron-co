import {
  products,
  defaultSettings,
  type Product,
  type StoreSettings,
  type Order,
} from "@saffron/core";
import { isLocal, hasDatabase, launchConfigured } from "./config";
import * as local from "./local-store";
import * as remote from "./production-store";
export const catalog = () =>
  isLocal()
    ? local.catalog()
    : hasDatabase()
      ? remote.remoteCatalog()
      : Promise.resolve(products);
export const settings = () =>
  isLocal()
    ? local.settings()
    : hasDatabase()
      ? remote.remoteSettings()
      : Promise.resolve(defaultSettings);
export async function storefront() {
  const [items, config] = await Promise.all([catalog(), settings()]);
  return {
    products: items,
    settings: config,
    mode: isLocal()
      ? "development"
      : launchConfigured() && config.checkoutEnabled
        ? "live"
        : "coming-soon",
  };
}
export const dashboard = () =>
  isLocal() ? local.dashboard() : remote.remoteDashboard();
export const createOrder = (input: Parameters<typeof local.createOrder>[0]) =>
  isLocal() ? local.createOrder(input) : remote.remoteCreateOrder(input);
export const updateProduct = (
  input: Product & { expectedStock?: number },
  actor: string,
) =>
  isLocal()
    ? local.updateProduct(input)
    : remote.remoteUpdateProduct(input, actor);
export const updateOrder = (
  input: {
    id: string;
    status: Order["status"];
    carrier?: string;
    trackingNumber?: string;
  },
  actor: string,
) =>
  isLocal() ? local.updateOrder(input) : remote.remoteUpdateOrder(input, actor);
export const updateSettings = (input: StoreSettings, actor: string) =>
  isLocal()
    ? local.updateSettings(input)
    : remote.remoteUpdateSettings(input, actor);
export const track = (reference: string, token: string) =>
  isLocal()
    ? local.track(reference, token)
    : remote.remoteTrack(reference, token);
