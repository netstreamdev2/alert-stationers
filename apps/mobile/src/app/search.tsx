import { useDeferredValue, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackButton, ErrorState, LoadingState } from "@/components/chrome";
import { SearchIcon } from "@/components/icons";
import { Text } from "@/components/text";
import { TileGrid } from "@/components/tile-grid";
import { useCatalogue } from "@/lib/catalogue";
import { control, font, icon, radius, space, type, useColors } from "@/theme";

const MAX_QUERY = 80;

const normalise = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ");

/** Searches the catalogue already on the phone: every word must match name, brand or aisle. */
export default function Search() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const catalogue = useCatalogue();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const words = normalise(deferred).split(/\s+/).filter(Boolean);

  const results =
    catalogue.data && words.length
      ? catalogue.data.products.filter((p) => {
          const category = catalogue.data.categories.find((cat) => cat.slug === p.category)?.name ?? "";
          const haystack = normalise(`${p.name} ${p.brand} ${category} ${p.subcategory.replace(/-/g, " ")}`);
          return words.every((w) => haystack.includes(w));
        })
      : [];

  return (
    <View style={styles.screen}>
      <View style={[styles.bar, { paddingTop: insets.top + space[1] }]}>
        <BackButton />
        <View style={[styles.field, { backgroundColor: c.surface, borderColor: c.line }]}>
          <SearchIcon color={c.muted} size={icon.md} />
          <TextInput
            autoFocus
            value={query}
            onChangeText={(text) => setQuery(text.slice(0, MAX_QUERY))}
            maxLength={MAX_QUERY}
            placeholder="Search pens, paper, lists…"
            placeholderTextColor={c.muted}
            accessibilityLabel="Search the shop"
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            selectionColor={c.pink}
            style={[styles.input, { color: c.ink }]}
          />
        </View>
      </View>

      {catalogue.isPending ? (
        <LoadingState label="Loading the shop" />
      ) : catalogue.isError ? (
        <ErrorState error={catalogue.error} onRetry={() => void catalogue.refetch()} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: insets.bottom + space[10] }}>
          {words.length ? (
            <>
              <Text size="small" color="muted" style={styles.count} accessibilityLiveRegion="polite">
                {results.length} {results.length === 1 ? "result" : "results"}
              </Text>
              {results.length ? (
                <TileGrid products={results} />
              ) : (
                <View style={styles.empty}>
                  <Text size="title" weight="bold" align="center">
                    Nothing matches “{deferred.trim()}”
                  </Text>
                  <Text size="bodyLg" color="muted" align="center">
                    Try a brand, or a simpler word like “pens” or “glue”.
                  </Text>
                </View>
              )}
            </>
          ) : (
            <View style={styles.empty}>
              <Text size="bodyLg" color="muted" align="center">
                Search by product, brand or aisle.
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bar: { flexDirection: "row", alignItems: "center", gap: space[3], paddingHorizontal: space[5], paddingBottom: space[3] },
  field: {
    flex: 1,
    height: control.field,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[4],
  },
  input: { flex: 1, fontFamily: font.medium, fontSize: type.bodyLg.size, paddingVertical: 0 },
  count: { paddingHorizontal: space[5], paddingBottom: space[3] },
  empty: { padding: space[8], gap: space[2], alignItems: "center" },
});
