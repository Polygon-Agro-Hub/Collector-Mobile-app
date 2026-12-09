import store from "@/services/reducxStore";
import React, { useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
  RefreshControl,
  BackHandler,
} from "react-native";
import { Feather, Ionicons } from "@expo/vector-icons";
import CustomHeader from "@/component/components/navigations/CustomHeader";
import LoadingPage from "@/component/components/loading/LoadingPage";
import NoDataScreen from "@/component/components/no-data/NoDataScreen";
import CustomCalendar from "@/component/components/popup/CustomcalendarModal";
import { AlertModal } from "@/component/components/popup/AlertModal";
import axios from "axios";
import environment from "@/environment/environment";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

export interface ShortageProductItem {
  srtAssignId: number;
  mpItemId: number;
  name: string;
  kg: number;
  assignedQty: number;
  shortageQty: number;
  shortageCreatedAt?: string;
  collectionDate?: string | null;
  collectionDateDisplay?: string | null;
  deadlineDate?: string | null;
  deadlineDateDisplay?: string | null;
  deadlineAt?: string | null;
  deadlineMs?: number | null;
  isExpired?: boolean;
  ceilingPrice: number;
  gradeAPrice?: number;
  image: string;
  reqStatus: "Pending" | "Completed" | null;
  assignStatus?: "Pending" | "Finalize";
}

const COLOMBO_OFFSET_MS = 330 * 60 * 1000;

const getColomboTodayDate = (serverOffsetMs = 0): Date => {
  const shifted = new Date(Date.now() + serverOffsetMs + COLOMBO_OFFSET_MS);
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
  );
};

const pad2 = (n: number): string => String(n).padStart(2, "0");

const formatDateQuery = (date: Date): string =>
  `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

const formatDateDisplay = (date: Date): string =>
  `${date.getFullYear()}/${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`;

const formatKg = (val: number | string | undefined | null): string => {
  if (val === undefined || val === null || val === "") return "0";
  const num = typeof val === "number" ? val : parseFloat(String(val));
  if (isNaN(num) || num <= 0) return "0";
  const rounded = Math.round(num * 1000) / 1000;
  return String(rounded);
};

const sortAlphabetically = (
  list: ShortageProductItem[],
): ShortageProductItem[] => {
  return [...list].sort((a, b) =>
    (a.name || "").localeCompare(b.name || "", undefined, {
      sensitivity: "base",
    }),
  );
};

export default function PurchaseShortage({
  route,
  navigation,
}: {
  route?: any;
  navigation: any;
}) {
  const { t } = useTranslation();
  const [products, setProducts] = useState<ShortageProductItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);
  const [selectedDate, setSelectedDate] = useState<Date>(() =>
    getColomboTodayDate(0),
  );
  const [showDatePicker, setShowDatePicker] = useState<boolean>(false);
  const [accessDeniedModal, setAccessDeniedModal] = useState<{
    visible: boolean;
    collectionDate: string;
    deadlineDate: string;
  }>({
    visible: false,
    collectionDate: "",
    deadlineDate: "",
  });

  // Latest server offset, readable inside focus callbacks without re-creating them
  const serverOffsetRef = useRef<number>(0);
  // Latest selected date, readable inside focus callbacks
  const selectedDateRef = useRef<Date>(selectedDate);
  selectedDateRef.current = selectedDate;
  // True while the user is on the PurchaseProduct detail screen
  const returningFromDetailRef = useRef<boolean>(false);
  // Used to ignore out-of-order / stale responses
  const requestIdRef = useRef<number>(0);

  const insets = useSafeAreaInsets();

  useFocusEffect(
    useCallback(() => {
      const onBackPress = () => {
        navigation.navigate("Main", { screen: "DistridutionaDashboard" });
        return true;
      };
      const backHandler = BackHandler.addEventListener(
        "hardwareBackPress",
        onBackPress,
      );
      return () => backHandler.remove();
    }, [navigation]),
  );

  const fetchShortages = useCallback(
    async (dateToFetch: Date, isPullRefresh = false) => {
      const requestId = ++requestIdRef.current;
      try {
        if (!isPullRefresh) {
          setLoading(true);
        }

        if (route?.params?.products && Array.isArray(route.params.products)) {
          setProducts(sortAlphabetically(route.params.products));
          return;
        }

        const token = store.getState().auth.token;
        const dateParam = formatDateQuery(dateToFetch);
        const res = await axios.get(
          `${environment.API_BASE_URL}api/purchase-shortage`,
          {
            params: { date: dateParam },
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          },
        );

        // A newer request has been started; ignore this response
        if (requestId !== requestIdRef.current) return;

        if (typeof res.data?.serverTimeMs === "number") {
          const offset = res.data.serverTimeMs - Date.now();
          serverOffsetRef.current = offset;
          setServerOffsetMs(offset);
        }

        if (res.data?.success && Array.isArray(res.data.data)) {
          setProducts(sortAlphabetically(res.data.data));
        } else {
          setProducts([]);
        }
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        console.error("Error fetching shortages:", err);
        if (route?.params?.products && Array.isArray(route.params.products)) {
          setProducts(sortAlphabetically(route.params.products));
        } else {
          setProducts([]);
        }
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [route?.params?.products],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchShortages(selectedDateRef.current, true);
    setRefreshing(false);
  }, [fetchShortages]);

  // Runs every time the screen gains focus.
  // - Tab opened / re-entered  -> reset the filter to today (Colombo time)
  // - Returning from PurchaseProduct -> keep the user's chosen date
  useFocusEffect(
    useCallback(() => {
      let dateToUse: Date;

      if (returningFromDetailRef.current) {
        returningFromDetailRef.current = false;
        dateToUse = selectedDateRef.current;
      } else {
        dateToUse = getColomboTodayDate(serverOffsetRef.current);
        setSelectedDate(dateToUse);
        setShowDatePicker(false);
      }

      fetchShortages(dateToUse);
    }, [fetchShortages]),
  );

  const evaluateItemDeadline = (item: ShortageProductItem) => {
    const collectionYmd =
      item.collectionDate ||
      (item.shortageCreatedAt
        ? new Date(Date.parse(item.shortageCreatedAt) + COLOMBO_OFFSET_MS)
            .toISOString()
            .slice(0, 10)
        : formatDateQuery(selectedDate));

    const [y, m, d] = collectionYmd.split("-").map(Number);
    const nextDayYmd = new Date(Date.UTC(y, m - 1, d + 1))
      .toISOString()
      .slice(0, 10);

    const collectionDisplay =
      item.collectionDateDisplay || collectionYmd.replace(/-/g, "/");
    const deadlineDisplay =
      item.deadlineDateDisplay || nextDayYmd.replace(/-/g, "/");

    const deadlineMs =
      typeof item.deadlineMs === "number"
        ? item.deadlineMs
        : Date.parse(`${nextDayYmd}T12:00:00+05:30`);

    const effectiveNowMs = Date.now() + serverOffsetMs;
    const isExpired = Boolean(item.isExpired) || effectiveNowMs >= deadlineMs;

    return {
      isExpired,
      collectionDisplay,
      deadlineDisplay,
    };
  };

  const handleProductPress = (item: ShortageProductItem) => {
    if (item.kg === 0) return;

    const { isExpired, collectionDisplay, deadlineDisplay } =
      evaluateItemDeadline(item);

    if (isExpired) {
      setAccessDeniedModal({
        visible: true,
        collectionDate: collectionDisplay,
        deadlineDate: deadlineDisplay,
      });
      return;
    }

    // Keep the chosen date when coming back from the detail screen
    returningFromDetailRef.current = true;
    navigation.navigate("PurchaseProduct", { product: item });
  };

  const renderAccessDeniedMessage = () => {
    const template = t("PurchaseShortage.DeadlineExceededMessage", {
      collectionDate: "__COLLECTION_DATE__",
      deadlineDate: "__DEADLINE_DATE__",
      defaultValue:
        "The shortage for __COLLECTION_DATE__ cannot be collected after 12:00 PM on __DEADLINE_DATE__.",
    });

    const parts = template.split(/(__COLLECTION_DATE__|__DEADLINE_DATE__)/g);

    return (
      <Text
        className="text-center text-[#4E4E4E] text-base leading-6 mb-5 px-1"
        style={{ textAlign: "center" }}
      >
        {parts.map((part, idx) => {
          if (part === "__COLLECTION_DATE__") {
            return (
              <Text key={idx} className="font-bold text-[#030E25]">
                {accessDeniedModal.collectionDate}
              </Text>
            );
          }
          if (part === "__DEADLINE_DATE__") {
            return (
              <Text key={idx} className="font-bold text-[#030E25]">
                {accessDeniedModal.deadlineDate}
              </Text>
            );
          }
          return <Text key={idx}>{part}</Text>;
        })}
      </Text>
    );
  };

  return (
    <View className="flex-1 bg-white">
      {/* Custom Header with title "Assigned Products" */}
      <CustomHeader
        title={t("PurchaseShortage.Assigned Products", "Assigned Products")}
        navigation={navigation}
        onBackPress={() =>
          navigation.navigate("Main", { screen: "DistridutionaDashboard" })
        }
      />

      {/* Collection Date Filter */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 20,
          paddingVertical: 12,
          backgroundColor: "#fff",
        }}
      >
        <Text
          style={{
            fontSize: 14,
            color: "#54617D",
            marginRight: 12,
            fontWeight: "500",
          }}
        >
          {t(
            "PurchaseShortage.FilterByCollectionDate",
            "Filter By Collection Date",
          )}
        </Text>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setShowDatePicker(true)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: "#B0C0D0",
            backgroundColor: "#fff",
          }}
        >
          <View
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: "#EDF2F7",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 8,
            }}
          >
            <Ionicons name="calendar-clear" size={16} color="black" />
          </View>
          <Text
            style={{
              fontSize: 14,
              fontWeight: "600",
              color: "#030E25",
            }}
          >
            {formatDateDisplay(selectedDate)}
          </Text>
        </TouchableOpacity>
      </View>

      {loading && !refreshing ? (
        <LoadingPage fullScreen message={t("ManagerTransactions.Loading")} />
      ) : products.length === 0 ? (
        /* Empty State */
        <NoDataScreen
          message={t(
            "PurchaseShortage.NoShortagesForDate",
            t(
              "PurchaseShortage.No assigned products message",
              "- You don't have any products assigned for purchase on this date. -",
            ),
          )}
        />
      ) : (
        /* Active Product List State */
        <ScrollView
          className="flex-1 bg-white px-6 pt-2"
          contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={["#030E25"]}
              tintColor="#030E25"
            />
          }
        >
          <View className="gap-4">
            {products.map((item) => {
              const isDisabled = item.kg === 0;
              const textColor = isDisabled ? "#4E52734D" : "#030E25";
              const subTextColor = isDisabled ? "#4E52734D" : "#676771";
              const dateColor = isDisabled ? "#4E52734D" : "#9A5B25";
              const displayCollectionDate =
                item.collectionDateDisplay || formatDateDisplay(selectedDate);

              return (
                <TouchableOpacity
                  key={item.srtAssignId}
                  disabled={isDisabled}
                  activeOpacity={isDisabled ? 1 : 0.8}
                  onPress={() => handleProductPress(item)}
                  style={{
                    borderColor: isDisabled ? "#4E52734D" : "#79747E33",
                    backgroundColor: isDisabled ? "#4E52734D" : "#FFFFFF",
                    shadowColor: "#000000",
                    shadowOffset: { width: 0, height: isDisabled ? 0 : 2 },
                    shadowOpacity: isDisabled ? 0 : 0.08,
                    shadowRadius: isDisabled ? 0 : 4,
                    elevation: isDisabled ? 0 : 3,
                  }}
                  className="flex-row items-center border rounded-2xl p-4"
                >
                  {/* Product Thumbnail with top layer overlay when disabled */}
                  <View className="relative w-12 h-12 rounded-xl mr-4 overflow-hidden">
                    <Image
                      source={{ uri: item.image }}
                      className="w-12 h-12 rounded-xl"
                      resizeMode="cover"
                    />
                    {isDisabled && (
                      <View className="absolute inset-0 rounded-xl z-10" />
                    )}
                  </View>

                  {/* Product Info */}
                  <View className="flex-1">
                    <Text
                      style={{ color: textColor }}
                      className="font-extrabold text-base"
                    >
                      {item.name}
                    </Text>
                    <Text
                      style={{ color: subTextColor }}
                      className="text-sm font-semibold mt-0.5"
                    >
                      {isDisabled
                        ? `0 ${t("PurchaseShortage.kg", "kg")}`
                        : `${formatKg(item.kg)} ${t("PurchaseShortage.kg", "kg")}`}
                    </Text>
                    <Text
                      style={{ color: dateColor }}
                      className="text-xs font-semibold mt-0.5"
                    >
                      {displayCollectionDate}
                    </Text>
                  </View>

                  {/* Arrow Chevron Right */}
                  <Feather name="chevron-right" size={22} color="black" />
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      )}

      {/* Collection Date Picker Modal (Future dates disabled) */}
      <CustomCalendar
        visible={showDatePicker}
        value={selectedDate}
        maximumDate={getColomboTodayDate(serverOffsetMs)}
        onClose={() => setShowDatePicker(false)}
        onConfirm={(date) => {
          setSelectedDate(date);
          setShowDatePicker(false);
          fetchShortages(date);
        }}
      />

      {/* Access Denied Modal when collection deadline has passed */}
      <AlertModal
        visible={accessDeniedModal.visible}
        title={t("PurchaseShortage.AccessDeniedTitle", "Access Denied!")}
        message={renderAccessDeniedMessage()}
        type="error"
        autoClose={false}
        showOkButton={true}
        onClose={() =>
          setAccessDeniedModal((prev) => ({ ...prev, visible: false }))
        }
      />
    </View>
  );
}