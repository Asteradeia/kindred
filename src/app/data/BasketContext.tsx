"use client";

import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { BasketItem } from "./basket";

interface BasketContextType {
  items: BasketItem[];
  addToBasket: (item: BasketItem) => void;
  removeFromBasket: (index: number) => void;
  updateQuantity: (index: number, quantity: number) => void;
}

const BasketContext = createContext<BasketContextType | undefined>(undefined);
const BASKET_STORAGE_KEY = "kindred-basket";
const EMPTY_BASKET: BasketItem[] = [];

let cachedSerializedBasket: string | null | undefined;
let cachedBasketItems: BasketItem[] = EMPTY_BASKET;
const basketSubscribers = new Set<() => void>();

function getBasketSnapshot(): BasketItem[] {
  if (typeof window === "undefined") return EMPTY_BASKET;

  let serializedBasket: string | null;
  try {
    serializedBasket = window.localStorage.getItem(BASKET_STORAGE_KEY);
  } catch (error) {
    console.error("Failed to load basket:", error);
    return EMPTY_BASKET;
  }

  if (serializedBasket === cachedSerializedBasket) return cachedBasketItems;

  cachedSerializedBasket = serializedBasket;
  try {
    const parsed: unknown = serializedBasket ? JSON.parse(serializedBasket) : [];
    cachedBasketItems = Array.isArray(parsed) ? (parsed as BasketItem[]) : EMPTY_BASKET;
  } catch (error) {
    console.error("Failed to load basket:", error);
    cachedBasketItems = EMPTY_BASKET;
  }

  return cachedBasketItems;
}

function subscribeToBasket(onStoreChange: () => void): () => void {
  basketSubscribers.add(onStoreChange);
  window.addEventListener("storage", handleStorageChange);

  return () => {
    basketSubscribers.delete(onStoreChange);
    window.removeEventListener("storage", handleStorageChange);
  };
}

function handleStorageChange(event: StorageEvent): void {
  if (event.key !== null && event.key !== BASKET_STORAGE_KEY) return;
  cachedSerializedBasket = undefined;
  basketSubscribers.forEach((subscriber) => subscriber());
}

function saveBasket(items: BasketItem[]): void {
  const serializedBasket = JSON.stringify(items);
  try {
    window.localStorage.setItem(BASKET_STORAGE_KEY, serializedBasket);
  } catch (error) {
    console.error("Failed to save basket:", error);
    return;
  }

  cachedSerializedBasket = serializedBasket;
  cachedBasketItems = items;
  basketSubscribers.forEach((subscriber) => subscriber());
}

export function BasketProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(
    subscribeToBasket,
    getBasketSnapshot,
    () => EMPTY_BASKET,
  );

  const addToBasket = (item: BasketItem) => {
    saveBasket([...getBasketSnapshot(), item]);
  };

  const removeFromBasket = (index: number) => {
    saveBasket(getBasketSnapshot().filter((_, i) => i !== index));
  };

  const updateQuantity = (index: number, quantity: number) => {
    saveBasket(
      getBasketSnapshot().map((item, i) =>
        i === index
          ? { ...item, quantity: Math.max(1, quantity) }
          : item
      ),
    );
  };

  return (
    <BasketContext.Provider
      value={{ items, addToBasket, removeFromBasket, updateQuantity }}
    >
      {children}
    </BasketContext.Provider>
  );
}

export function useBasket() {
  const context = useContext(BasketContext);

  if (!context) {
    throw new Error("useBasket must be used within a BasketProvider");
  }

  return context;
}
