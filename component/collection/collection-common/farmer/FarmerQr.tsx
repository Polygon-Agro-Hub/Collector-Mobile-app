import store from "@/services/reducxStore";
import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Image,
  Alert,
  BackHandler,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Share,
} from "react-native";
import { useRoute, RouteProp } from "@react-navigation/native";
import axios from "axios";
import environment from "@/environment/environment";
import { StackNavigationProp } from "@react-navigation/stack";
import { RootStackParamList } from "@/types/types";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { saveImageToGallery } from "@/utils/mediaSave";
import FarmerQrSkeletonLoader from "@/component/components/skeletons/FarmerQrSkeletonLoader";
import { useFocusEffect } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import i18n from "@/i18n/i18n";
import CustomHeader from "@/component/components/navigations/CustomHeader";
import { MaterialIcons } from "@expo/vector-icons";
import DownloadShareButtons from "@/component/components/buttons/DownloadShareButtons";

const api = axios.create({
  baseURL: environment.API_BASE_URL,
});

type FarmerQrNavigationProp = StackNavigationProp<
  RootStackParamList,
  "FarmerQr"
>;

interface FarmerQrProps {
  navigation: FarmerQrNavigationProp;
}

type FarmerQrRouteProp = RouteProp<RootStackParamList, "FarmerQr">;

const FarmerQr: React.FC<FarmerQrProps> = ({ navigation }) => {
  const [farmerName, setFarmerName] = useState("");
  const [farmerNIC, setFarmerNIC] = useState("");
  const [farmerQRCode, setFarmerQRCode] = useState<string | null>(null);
  const [farmerPhone, setFarmerPhone] = useState("");
  const [farmerLanguage, setFarmerLanguage] = useState("");
  const [loading, setLoading] = useState<boolean>(true);
  const [checkingPensionStatus, setCheckingPensionStatus] = useState(false);
  const [isShiftEnded, setIsShiftEnded] = useState<boolean>(false);
  const { t } = useTranslation();

  const route = useRoute<FarmerQrRouteProp>();
  const { userId } = route.params;
  const [jobRole, setJobRole] = useState<string | null>(null);

  useEffect(() => {
    const fetchJobRole = async () => {
      try {
        const role = store.getState().auth.jobRole;
        setJobRole(role);
      } catch (error) {
        console.error("Error fetching job role:", error);
      }
    };
    fetchJobRole();
  }, []);

  const fetchShiftStatus = useCallback(async () => {
    try {
      const token = store.getState().auth.token;
      if (!token) return;

      const shiftRes = await axios.get(
        `${environment.API_BASE_URL}api/shift/status`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );

      if (shiftRes.data?.success && shiftRes.data?.data) {
        setIsShiftEnded(Number(shiftRes.data.data.isEnded) === 1);
      }
    } catch (error) {
      console.error("Error fetching shift status in FarmerQr:", error);
    }
  }, []);

  useEffect(() => {
    fetchShiftStatus();
  }, [fetchShiftStatus]);

  useEffect(() => {
    const fetchFarmerData = async () => {
      try {
        const response = await api.get(`api/farmer/register-farmer/${userId}`);
        const {
          firstName,
          lastName,
          NICnumber,
          qrCode,
          phoneNumber,
          language,
        } = response.data;

        setFarmerName(`${firstName} ${lastName}`);
        setFarmerNIC(NICnumber);
        if (qrCode) {
          setFarmerQRCode(qrCode);
        } else {
          console.log("No QR Code data found");
        }

        setFarmerPhone(phoneNumber);
        setFarmerLanguage(language);
        setTimeout(() => {
          setLoading(false);
        }, 2000);
      } catch (error) {
        Alert.alert(
          t("Error.error"),
          t("Error.Failed to fetch farmer details"),
          [{ text: t("AlertModal.OK", "OK") }],
        );
        setLoading(false);
      }
    };

    fetchFarmerData();
  }, [userId]);

  const checkPensionStatus = async () => {
    try {
      setCheckingPensionStatus(true);

      const token = store.getState().auth.token;

      if (!token) {
        Alert.alert(
          t("Error.error"),
          t(
            "FarmerQr.Authentication token not found",
            "Authentication token not found",
          ),
          [{ text: t("AlertModal.OK", "OK") }],
        );
        setCheckingPensionStatus(false);
        return;
      }

      const eligibilityResponse = await api.get(
        `api/pension/check-eligibility/${userId}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!eligibilityResponse.data.eligible) {
        setCheckingPensionStatus(false);
        navigation.navigate("NotEligibleScreen");
        return;
      }

      const statusResponse = await api.post(
        `api/pension/pension-request/check-status-by-nic`,
        { nic: farmerNIC },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      setCheckingPensionStatus(false);

      if (statusResponse.data.status) {
        if (statusResponse.data.hasPensionRequest) {
          navigation.navigate("GoviPensionStatus", {
            status: statusResponse.data.reqStatus,
            creatAt: statusResponse.data.requestCreatedAt,
          });
        } else {
          navigation.navigate("GoviPensionForm", {
            farmerNIC: farmerNIC,
            farmerPhone: farmerPhone,
            userId: userId,
          });
        }
      } else {
        const errorMsg = statusResponse.data?.message;
        Alert.alert(
          t("Error.error"),
          errorMsg
            ? (t(`FarmerQr.${errorMsg}`, errorMsg) as string)
            : t(
                "FarmerQr.Failed to check pension status",
                "Failed to check pension status",
              ),
          [{ text: t("AlertModal.OK", "OK") }],
        );
      }
    } catch (error: any) {
      setCheckingPensionStatus(false);
      console.error("Error checking pension eligibility/status:", error);

      if (error.response?.status === 401) {
        Alert.alert(
          t("Error.error"),
          t(
            "FarmerQr.Authentication failed. Please login again.",
            "Authentication failed. Please login again.",
          ),
          [{ text: t("AlertModal.OK", "OK") }],
        );
      } else if (error.response?.data?.message) {
        const errorMsg = error.response.data.message;
        Alert.alert(
          t("Error.error"),
          t(`FarmerQr.${errorMsg}`, errorMsg) as string,
          [{ text: t("AlertModal.OK", "OK") }],
        );
      } else {
        Alert.alert(
          t("Error.error"),
          t(
            "FarmerQr.Failed to check pension status. Please try again.",
            "Failed to check pension status. Please try again.",
          ),
          [{ text: t("AlertModal.OK", "OK") }],
        );
      }
    }
  };

  const downloadQRCode = async () => {
    try {
      if (!farmerQRCode) {
        Alert.alert(t("Error.error"), t("Error.noQRCodeAvailable"), [
          { text: t("AlertModal.OK", "OK") },
        ]);
        return;
      }

      const success = await saveImageToGallery(farmerQRCode, "Farmer_QRCode");
      if (success) {
        Alert.alert(
          t("QRcode.successTitle", "Success"),
          t("Error.AttachmentHasBeenSavedToYourSelectedFolder"),
          [{ text: t("AlertModal.OK", "OK") }],
        );
      }
    } catch (error) {
      console.error("Download error:", error);
      Alert.alert(t("Error.error"), t("Error.failedSaveQRCode"), [
        { text: t("AlertModal.OK", "OK") },
      ]);
    }
  };

  const shareQRCode = async () => {
    try {
      if (!farmerQRCode) {
        Alert.alert(t("Error.error"), t("Error.noQRCodeAvailable"), [
          { text: t("AlertModal.OK", "OK") },
        ]);
        return;
      }

      // Try expo-sharing first (shares the actual image file)
      if (await Sharing.isAvailableAsync()) {
        try {
          const fileUri = `${(FileSystem as any).cacheDirectory}Farmer_QRCode_${Date.now()}.png`;
          const downloaded = await FileSystem.downloadAsync(farmerQRCode, fileUri);
          await Sharing.shareAsync(downloaded.uri, {
            mimeType: "image/png",
            dialogTitle: "Share QR Code",
            UTI: "public.png",
          });
          return;
        } catch (sharingError) {
          console.warn("expo-sharing failed, falling back to Share.share:", sharingError);
        }
      }

      // Fallback: share the QR code URL as text (works with Google Chat, etc.)
      await Share.share({
        message: farmerQRCode,
        url: farmerQRCode, // iOS uses url; Android uses message
        title: "Share QR Code",
      });
    } catch (error) {
      console.error("Share error:", error);
      Alert.alert(t("Error.error"), t("QRcode.failedShareQRCode"), [
        { text: t("AlertModal.OK", "OK") },
      ]);
    }
  };

  const handleBackPress = () => {
    if (
      jobRole === "Collection Officer" ||
      jobRole === "Collection Centre Manager"
    ) {
      navigation.navigate("Main" as any, { screen: "CollectionDashboard" });
    } else {
      navigation.navigate("Main" as any, { screen: "CollectionDashboard" });
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchShiftStatus();
      const subscription = BackHandler.addEventListener(
        "hardwareBackPress",
        () => {
          handleBackPress();
          return true;
        },
      );
      return () => subscription.remove();
    }, [handleBackPress, fetchShiftStatus]),
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1 }}
    >
      {/* Custom Header */}
      <CustomHeader
        title={t("FarmerQr.FarmerDetails")}
        showBackButton={true}
        navigation={navigation}
        onBackPress={handleBackPress}
      />

      {/* Pension Status Checking Overlay */}
      {checkingPensionStatus && (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "#00000040",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 50,
          }}
        >
          <View className="bg-white p-6 rounded-2xl items-center">
            <ActivityIndicator size="large" color="#980775" />
            <Text className="mt-4 text-gray-700 font-medium">
              {t("FarmerQr.Checking pension status...")}
            </Text>
          </View>
        </View>
      )}

      <ScrollView
        className="bg-white"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
        showsVerticalScrollIndicator={false}
      >
        <View className="flex-1 w-full max-w-[500px] mx-auto px-4">
          {loading ? (
            <FarmerQrSkeletonLoader />
          ) : (
            <View className="flex-1 justify-center items-center">
              {/* Farmer Name and NIC - Centered */}
              <View className="items-center mt-2 mb-6">
                <Text className="text-xl font-bold text-gray-800 mb-2">
                  {farmerName}
                </Text>
                <Text className="text-gray-500 text-base">{farmerNIC}</Text>
              </View>

              {/* QR Code - Centered */}
              <View className="items-center mb-8">
                {farmerQRCode ? (
                  <Image
                    source={{ uri: farmerQRCode }}
                    style={{
                      width: 280,
                      height: 280,
                      borderWidth: 1,
                      borderColor: "#FAE432",
                      borderRadius: 8,
                    }}
                  />
                ) : (
                  <Text className="text-red-500 text-center">
                    {t("FarmerQr.QRavailable")}
                  </Text>
                )}
              </View>

              {/* Shift Ended Notice & Collect Button - Centered */}
              <View className="items-center mb-6 mx-4">
                {isShiftEnded && (
                  <View className="flex-row items-center justify-center mb-2.5">
                    <MaterialIcons
                      name="error"
                      size={18}
                      color="#980775"
                      style={{ marginRight: 6 }}
                    />
                    <Text className="text-[#980775] text-sm font-semibold">
                      {t(
                        "FarmerQr.ShiftEndedForToday",
                        "Shift has been ended for today!",
                      )}
                    </Text>
                  </View>
                )}
                <TouchableOpacity
                  className={`rounded-full items-center justify-center ${
                    !farmerQRCode || isShiftEnded
                      ? "bg-[#A3A3A3]"
                      : "bg-[#980775]"
                  }`}
                  onPress={() =>
                    navigation.navigate("Main", {
                      screen: "UnregisteredCropDetails",
                      params: { userId, farmerPhone, farmerLanguage },
                    } as any)
                  }
                  disabled={!farmerQRCode || isShiftEnded}
                  style={{
                    shadowColor: "#000000",
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: !farmerQRCode || isShiftEnded ? 0.08 : 0.25,
                    shadowRadius: 10,
                    elevation: !farmerQRCode || isShiftEnded ? 2 : 6,
                    width: 293,
                    height: 50,
                  }}
                >
                  <Text className="text-white text-lg font-medium">
                    {t("FarmerQr.Collect")}
                  </Text>
                </TouchableOpacity>
              </View>

              <View className="items-center mb-8 mx-4">
                <TouchableOpacity
                  style={{
                    width: 293,
                    height: 50,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: "#000000",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#FFFFFF",
                    shadowColor: "#000000",
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.25,
                    shadowRadius: 10,
                    elevation: 5,
                  }}
                  onPress={checkPensionStatus}
                  disabled={checkingPensionStatus}
                  activeOpacity={0.8}
                >
                  {checkingPensionStatus ? (
                    <ActivityIndicator size="small" color="#606060" />
                  ) : (
                    <Text
                      className="text-gray-700 text-lg font-medium"
                      style={{
                        textAlign: "center",
                        alignSelf: "stretch",
                      }}
                    >
                      {t("FarmerQr.Apply For Pension")}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
        <View className="flex-1 justify-center">
          {/* Download and Share buttons - Centered */}
          <DownloadShareButtons
            onDownload={downloadQRCode}
            onShare={shareQRCode}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default FarmerQr;
