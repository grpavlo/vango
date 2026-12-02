// src/screens/EditProfile.js
import React, { useState, useEffect, useRef } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  BackHandler,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import Screen from "../components/Screen";
import { Ionicons } from "@expo/vector-icons";
import AppText from "../components/AppText";
import AppInput from "../components/AppInput";
import AppButton from "../components/AppButton";
import PhotoPicker from "../components/PhotoPicker";
import CheckBox from "../components/CheckBox";
import { colors } from "../components/Colors";
import { errorDialog } from "../errorDialog";
import { apiFetch, HOST_URL } from "../api";
import { useAuth } from "../AuthContext";
import { useToast } from "../components/Toast";
import { formatUaPhoneInput, isCompleteUaPhone } from "../phoneMask";

export default function EditProfile({ navigation, route }) {
  const user = route.params?.user;
  const { token } = useAuth();
  const toast = useToast();

  // Текстові поля
  const [fullName, setFullName] = useState(user?.name || "");
  const [phone, setPhone] = useState(formatUaPhoneInput(user?.phone || ""));
  const [noInn, setNoInn] = useState(false);
  const [inn, setInn] = useState("");

  const [passportSeries, setPassportSeries] = useState("");
  const [passportNumber, setPassportNumber] = useState("");

  const [driverLicenseSeries, setDriverLicenseSeries] = useState("");
  const [driverLicenseNumber, setDriverLicenseNumber] = useState("");

  const [vehicleTechSeries, setVehicleTechSeries] = useState("");
  const [vehicleTechNumber, setVehicleTechNumber] = useState("");

  const [carMake, setCarMake] = useState("");
  const [carModel, setCarModel] = useState("");
  const [carYear, setCarYear] = useState("");
  const [carPlate, setCarPlate] = useState("");
  const [carLengthMm, setCarLengthMm] = useState("");
  const [carWidthMm, setCarWidthMm] = useState("");
  const [carHeightMm, setCarHeightMm] = useState("");

  // Фото (зберігаємо URI)
  const [innDocPhoto, setInnDocPhoto] = useState(null);
  const [passportPhotoMain, setPassportPhotoMain] = useState(null);
  const [passportPhotoRegistration, setPassportPhotoRegistration] =
    useState(null);
  const [driverLicensePhoto, setDriverLicensePhoto] = useState(null);
  const [vehicleTechPhoto, setVehicleTechPhoto] = useState(null);
  const [carPhotoFrontRight, setCarPhotoFrontRight] = useState(null);
  const [carPhotoRearLeft, setCarPhotoRearLeft] = useState(null);
  const [carPhotoInterior, setCarPhotoInterior] = useState(null);
  const [selfiePhoto, setSelfiePhoto] = useState(null);
  const [step, setStep] = useState(0);
  const [stepError, setStepError] = useState("");
  const [saving, setSaving] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (step === 0) return false;
      setStepError("");
      setStep((s) => s - 1);
      return true;
    });
    return () => sub.remove();
  }, [step]);

  function fullUrl(path) {
    if (!path) return null;
    if (path.startsWith("http")) return path;
    return `${HOST_URL}${path}`;
  }

  // Підтягнути наявний профіль (якщо є). Пріоритет: User (customer profile) → driver profile
  useEffect(() => {
    (async () => {
      try {
        const [meRes, driverRes] = await Promise.all([
          apiFetch("/auth/me", {
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => null),
          apiFetch("/driver-profile/me", {
            method: "GET",
            headers: { Authorization: `Bearer ${token}` },
          }).catch(() => null),
        ]);

        const data = driverRes;
        const me = meRes;

        // ПІБ: пріоритет User.firstName+lastName+patronymic → driver fullName → user.name
        let fullNameVal = "";
        if (me?.firstName || me?.lastName || me?.patronymic) {
          fullNameVal = [me.lastName, me.firstName, me.patronymic]
            .filter(Boolean)
            .join(" ");
        }
        if (!fullNameVal && data?.fullName) fullNameVal = data.fullName;
        if (!fullNameVal && (user?.name || me?.name)) fullNameVal = user?.name || me?.name;
        setFullName(fullNameVal);

        setPhone(formatUaPhoneInput(data?.user?.phone ?? me?.phone ?? user?.phone ?? ""));

        setNoInn(Boolean(data?.noInn));
        setInn(data?.inn ?? "");

        setPassportSeries(data?.passportSeries ?? "");
        setPassportNumber(data?.passportNumber ?? "");

        setDriverLicenseSeries(data?.driverLicenseSeries ?? "");
        setDriverLicenseNumber(data?.driverLicenseNumber ?? "");

        setVehicleTechSeries(data?.vehicleTechSeries ?? "");
        setVehicleTechNumber(data?.vehicleTechNumber ?? "");

        setCarMake(data?.carMake ?? "");
        setCarModel(data?.carModel ?? "");
        setCarYear(data?.carYear ? String(data.carYear) : "");
        setCarPlate(data?.carPlate ?? "");
        setCarLengthMm(data?.carLengthMm ? String(data.carLengthMm) : "");
        setCarWidthMm(data?.carWidthMm ? String(data.carWidthMm) : "");
        setCarHeightMm(data?.carHeightMm ? String(data.carHeightMm) : "");

        // Фото
        setInnDocPhoto(fullUrl(data?.innDocPhoto) || null);
        setPassportPhotoMain(fullUrl(data?.passportPhotoMain) || null);
        setPassportPhotoRegistration(
          fullUrl(data?.passportPhotoRegistration) || null
        );
        setDriverLicensePhoto(fullUrl(data?.driverLicensePhoto) || null);
        setVehicleTechPhoto(fullUrl(data?.vehicleTechPhoto) || null);
        setCarPhotoFrontRight(fullUrl(data?.carPhotoFrontRight) || null);
        setCarPhotoRearLeft(fullUrl(data?.carPhotoRearLeft) || null);
        setCarPhotoInterior(fullUrl(data?.carPhotoInterior) || null);
        // Селфі: пріоритет User.selfiePhoto → driver selfiePhoto
        setSelfiePhoto(
          fullUrl(me?.selfiePhoto) || fullUrl(data?.selfiePhoto) || null
        );
      } catch (e) {
        // ок, якщо ще не створено
      }
    })();
  }, [token]);

  // function appendFile(fd, fieldName, uri) {
  //   if (!uri) return;
  //   const filename = uri.split("/").pop() || `${fieldName}.jpg`;
  //   const match = /\.([a-zA-Z0-9]+)$/.exec(filename || "");
  //   const type = match ? `image/${match[1].toLowerCase()}` : "image/jpeg";
  //   fd.append(fieldName, { uri, name: filename, type });
  // }

  // Приймає: string | {uri:string}| Array<...>
  function normalizeUri(input) {
    if (!input) return null;
    const v = Array.isArray(input) ? input[0] : input;
    if (typeof v === "string") return v;
    if (typeof v === "object" && v) return v.uri || v.url || v.path || null;
    return null;
  }

  function isLocalFile(u) {
    return (
      typeof u === "string" &&
      (u.startsWith("file:") || u.startsWith("content:"))
    );
  }

  function appendFile(fd, fieldName, value) {
    const u = normalizeUri(value);
    if (!u) return;
    // Якщо це вже URL з сервера (/uploads/ або http/https) — не переаплоадимо
    if (!isLocalFile(u)) return;
    const last = u.split("/").pop() || `${fieldName}.jpg`;
    const clean = last.split("?")[0];
    const ext = (clean.match(/\.([a-z0-9]+)$/i)?.[1] || "jpg").toLowerCase();
    const type = `image/${ext === "jpg" ? "jpeg" : ext}`;
    fd.append(fieldName, { uri: u, name: clean, type });
  }

  // ── Кроки анкети ──
  // Кожен крок перевіряється окремо при «Далі»; збереження надсилає всю анкету
  // одним запитом, як і раніше.
  function validateStep(index) {
    const filled = (v) => String(v || "").trim().length > 0;
    const positiveInt = (v) => {
      const n = Number.parseInt(String(v || "").trim(), 10);
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    if (index === 0) {
      if (!filled(fullName)) return "Вкажіть ПІБ";
      if (!filled(phone)) return "Вкажіть номер телефону";
      if (!isCompleteUaPhone(phone.trim())) return "Некоректний номер телефону";
      if (!noInn && !filled(inn)) return "Вкажіть ІПН або поставте відмітку «Не маю ІПН»";
      if (noInn && !innDocPhoto) return "Додайте підтвердження відсутності ІПН";
      return null;
    }
    if (index === 1) {
      if (!filled(passportNumber)) return "Вкажіть номер паспорта";
      if (!passportPhotoMain) return "Додайте фото сторінки паспорта з фото";
      if (!passportPhotoRegistration) return "Додайте фото сторінки прописки";
      if (!filled(driverLicenseNumber)) return "Вкажіть номер посвідчення водія";
      if (!driverLicensePhoto) return "Додайте фото посвідчення водія";
      if (!filled(vehicleTechNumber)) return "Вкажіть номер техпаспорта";
      if (!vehicleTechPhoto) return "Додайте фото техпаспорта";
      return null;
    }
    if (index === 2) {
      if (!filled(carPlate)) return "Вкажіть державний номер авто";
      if (!filled(carMake)) return "Вкажіть марку авто";
      if (!filled(carModel)) return "Вкажіть модель авто";
      const year = positiveInt(carYear);
      if (!year || year <= 1900) return "Вкажіть рік випуску авто";
      if (!positiveInt(carLengthMm)) return "Вкажіть довжину кузова, мм";
      if (!positiveInt(carWidthMm)) return "Вкажіть ширину кузова, мм";
      if (!positiveInt(carHeightMm)) return "Вкажіть висоту кузова, мм";
      return null;
    }
    if (index === 3) {
      if (!carPhotoFrontRight) return "Додайте фото авто спереду справа";
      if (!carPhotoRearLeft) return "Додайте фото авто ззаду справа";
      if (!carPhotoInterior) return "Додайте фото кузова всередині";
      if (!selfiePhoto) return "Додайте селфі";
      return null;
    }
    return null;
  }

  function scrollToTop() {
    scrollRef.current?.scrollTo?.({ x: 0, y: 0, animated: true });
  }

  function goToStep(index) {
    setStepError("");
    setStep(index);
    scrollToTop();
  }

  function handleNext() {
    const message = validateStep(step);
    if (message) {
      setStepError(message);
      return;
    }
    goToStep(step + 1);
  }

  async function saveProfile() {
    if (saving) return;
    for (let i = 0; i < PROFILE_STEPS.length; i += 1) {
      const message = validateStep(i);
      if (message) {
        setStep(i);
        setStepError(message);
        scrollToTop();
        return;
      }
    }
    setSaving(true);
    try {
      const trimmedFullName = fullName.trim();
      const trimmedPhone = phone.trim();

      const fd = new FormData();
      fd.append("fullName", trimmedFullName);
      fd.append("noInn", noInn ? "true" : "false");
      if (!noInn) {
        fd.append("inn", inn.trim());
      }

      fd.append("passportSeries", passportSeries.trim());
      fd.append("passportNumber", passportNumber.trim());
      fd.append("driverLicenseSeries", driverLicenseSeries.trim());
      fd.append("driverLicenseNumber", driverLicenseNumber.trim());
      fd.append("vehicleTechSeries", vehicleTechSeries.trim());
      fd.append("vehicleTechNumber", vehicleTechNumber.trim());

      fd.append("carMake", carMake.trim());
      fd.append("carModel", carModel.trim());
      fd.append("carYear", String(Number.parseInt(carYear.trim(), 10)));
      fd.append("carPlate", carPlate.trim());
      fd.append("carLengthMm", String(Number.parseInt(carLengthMm.trim(), 10)));
      fd.append("carWidthMm", String(Number.parseInt(carWidthMm.trim(), 10)));
      fd.append("carHeightMm", String(Number.parseInt(carHeightMm.trim(), 10)));

      appendFile(fd, "innDocPhoto", innDocPhoto);
      appendFile(fd, "passportPhotoMain", passportPhotoMain);
      appendFile(fd, "passportPhotoRegistration", passportPhotoRegistration);
      appendFile(fd, "driverLicensePhoto", driverLicensePhoto);
      appendFile(fd, "vehicleTechPhoto", vehicleTechPhoto);
      appendFile(fd, "carPhotoFrontRight", carPhotoFrontRight);
      appendFile(fd, "carPhotoRearLeft", carPhotoRearLeft);
      appendFile(fd, "carPhotoInterior", carPhotoInterior);
      appendFile(fd, "selfiePhoto", selfiePhoto);

      await apiFetch("/driver-profile/me", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });

      await apiFetch("/auth/profile", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: trimmedFullName,
          phone: trimmedPhone,
        }),
      });

      toast.show("Анкету збережено");
      navigation.goBack();
    } catch (err) {
      console.log(err);
      errorDialog("Не вдалося зберегти анкету", err);
    } finally {
      setSaving(false);
    }
  }

  const photoTile = (label, value, setValue, opts = {}) => (
    <View style={styles.photoBlock}>
      <PhotoPicker
        variant="tile"
        label={label}
        required={opts.required !== false}
        photos={value ? [value] : []}
        onChange={(arr) => {
          setValue(arr?.[0] || null);
          if (stepError) setStepError("");
        }}
        maxCount={1}
      />
      {opts.hint ? <AppText style={styles.hint}>{opts.hint}</AppText> : null}
    </View>
  );

  const section = (title, icon, children) => (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.cardIcon}>
          <Ionicons name={icon} size={18} color={colors.primary} />
        </View>
        <AppText style={styles.cardTitle}>{title}</AppText>
      </View>
      {children}
    </View>
  );

  function renderStep() {
    if (step === 0) {
      return (
        <>
          {section("Про вас", "person-outline", (
            <>
              <AppInput
                label="ПІБ"
                required
                placeholder="Прізвище, ім'я, по батькові"
                value={fullName}
                onChangeText={setFullName}
                autoCapitalize="words"
                returnKeyType="next"
              />
              <AppInput
                label="Номер телефону"
                required
                placeholder="+380XXXXXXXXX"
                value={phone}
                onChangeText={(t) => setPhone(formatUaPhoneInput(t))}
                keyboardType="phone-pad"
                maxLength={13}
              />
            </>
          ))}
          {section("ІПН", "card-outline", (
            <>
              <AppInput
                label="ІПН"
                required={!noInn}
                placeholder="10 цифр"
                value={inn}
                onChangeText={(text) => setInn(text.replace(/\D/g, "").slice(0, 10))}
                editable={!noInn}
                keyboardType="number-pad"
                maxLength={10}
              />
              <CheckBox value={noInn} onChange={setNoInn} label="Не маю ІПН" />
              {noInn &&
                photoTile(
                  "Сторінка паспорта про відмову від ІПН",
                  innDocPhoto,
                  setInnDocPhoto
                )}
            </>
          ))}
        </>
      );
    }
    if (step === 1) {
      return (
        <>
          {section("Паспорт", "document-text-outline", (
            <>
              <View style={styles.row}>
                <AppInput style={styles.colSmall} label="Серія" placeholder="АА" value={passportSeries} onChangeText={setPassportSeries} autoCapitalize="characters" />
                <AppInput style={styles.col} label="Номер" required placeholder="Номер" value={passportNumber} onChangeText={setPassportNumber} keyboardType="number-pad" />
              </View>
              <AppText style={styles.hint}>Для ID-картки серію не заповнюйте.</AppText>
              {photoTile("Сторінка з фото", passportPhotoMain, setPassportPhotoMain)}
              {photoTile("Сторінка з пропискою", passportPhotoRegistration, setPassportPhotoRegistration)}
            </>
          ))}
          {section("Посвідчення водія", "id-card-outline", (
            <>
              <View style={styles.row}>
                <AppInput style={styles.colSmall} label="Серія" placeholder="ААА" value={driverLicenseSeries} onChangeText={setDriverLicenseSeries} autoCapitalize="characters" />
                <AppInput style={styles.col} label="Номер" required placeholder="Номер" value={driverLicenseNumber} onChangeText={setDriverLicenseNumber} keyboardType="number-pad" />
              </View>
              {photoTile("Фото посвідчення", driverLicensePhoto, setDriverLicensePhoto)}
            </>
          ))}
          {section("Техпаспорт авто", "reader-outline", (
            <>
              <View style={styles.row}>
                <AppInput style={styles.colSmall} label="Серія" placeholder="ААА" value={vehicleTechSeries} onChangeText={setVehicleTechSeries} autoCapitalize="characters" />
                <AppInput style={styles.col} label="Номер" required placeholder="Номер" value={vehicleTechNumber} onChangeText={setVehicleTechNumber} />
              </View>
              {photoTile("Фото техпаспорта", vehicleTechPhoto, setVehicleTechPhoto)}
            </>
          ))}
        </>
      );
    }
    if (step === 2) {
      return (
        <>
          {section("Автомобіль", "car-outline", (
            <>
              <AppInput label="Держномер" required placeholder="АА1234ВВ" autoCapitalize="characters" value={carPlate} onChangeText={setCarPlate} />
              <View style={styles.row}>
                <AppInput style={styles.col} label="Марка" required placeholder="Fiat" value={carMake} onChangeText={setCarMake} />
                <AppInput style={styles.col} label="Модель" required placeholder="Ducato" value={carModel} onChangeText={setCarModel} />
              </View>
              <AppInput label="Рік випуску" required placeholder="2018" value={carYear} onChangeText={(t) => setCarYear(t.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" maxLength={4} />
            </>
          ))}
          {section("Розміри кузова", "cube-outline", (
            <>
              <AppText style={styles.hint}>
                Внутрішні розміри вантажного відсіку в міліметрах. За ними замовники бачать, чи вміститься вантаж.
              </AppText>
              <View style={styles.row}>
                <AppInput style={styles.col} label="Довжина, мм" required placeholder="3000" value={carLengthMm} onChangeText={(t) => setCarLengthMm(t.replace(/\D/g, ""))} keyboardType="number-pad" />
                <AppInput style={styles.col} label="Ширина, мм" required placeholder="1700" value={carWidthMm} onChangeText={(t) => setCarWidthMm(t.replace(/\D/g, ""))} keyboardType="number-pad" />
                <AppInput style={styles.col} label="Висота, мм" required placeholder="1800" value={carHeightMm} onChangeText={(t) => setCarHeightMm(t.replace(/\D/g, ""))} keyboardType="number-pad" />
              </View>
            </>
          ))}
        </>
      );
    }
    return (
      <>
        {section("Фото авто", "camera-outline", (
          <>
            {photoTile("Спереду справа", carPhotoFrontRight, setCarPhotoFrontRight, { hint: "Щоб було видно номер і бік авто." })}
            {photoTile("Ззаду зліва", carPhotoRearLeft, setCarPhotoRearLeft)}
            {photoTile("Кузов всередині", carPhotoInterior, setCarPhotoInterior)}
          </>
        ))}
        {section("Селфі", "happy-outline", (
          photoTile("Ваше фото", selfiePhoto, setSelfiePhoto, { hint: "Обличчя добре видно, без окулярів і головного убору." })
        ))}
      </>
    );
  }

  const isLastStep = step === PROFILE_STEPS.length - 1;
  // Після невдалої спроби показуємо наступне незаповнене поле кроку;
  // коли все виправлено, повідомлення зникає само.
  const liveError = stepError ? validateStep(step) : null;

  return (
    <Screen hasFooter>
      <SafeAreaView style={styles.safeAreaContainer}>
        <View style={styles.appBar}>
          <TouchableOpacity
            onPress={() => (step > 0 ? goToStep(step - 1) : navigation.goBack())}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={step > 0 ? "Попередній крок" : "Назад"}
          >
            <Ionicons name="arrow-back" size={24} color="#111827" />
          </TouchableOpacity>
          <AppText style={styles.title}>Анкета водія</AppText>
          <AppText style={styles.stepCounter}>
            {step + 1} з {PROFILE_STEPS.length}
          </AppText>
        </View>

        <View style={styles.steps}>
          {PROFILE_STEPS.map((s, i) => (
            <TouchableOpacity
              key={s.key}
              style={styles.stepItem}
              onPress={() => goToStep(i)}
              accessibilityRole="button"
              accessibilityState={{ selected: i === step }}
              accessibilityLabel={`Крок ${i + 1}: ${s.title}`}
            >
              <View style={[styles.stepBar, i <= step && styles.stepBarOn]} />
              <AppText style={[styles.stepLabel, i === step && styles.stepLabelOn]} numberOfLines={1}>
                {s.title}
              </AppText>
            </TouchableOpacity>
          ))}
        </View>

        <KeyboardAwareScrollView
          innerRef={(ref) => {
            scrollRef.current = ref;
          }}
          keyboardShouldPersistTaps="handled"
          extraScrollHeight={80}
          enableOnAndroid
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.container}
          style={styles.scroll}
        >
          {renderStep()}
        </KeyboardAwareScrollView>

        <View style={styles.footer}>
          {liveError ? (
            <View style={styles.errorBox} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle" size={18} color={colors.danger} />
              <AppText style={styles.errorText}>{liveError}</AppText>
            </View>
          ) : null}
          <View style={styles.footerRow}>
            {step > 0 && (
              <AppButton
                title="Назад"
                variant="text"
                fullWidth={false}
                onPress={() => goToStep(step - 1)}
                style={styles.footerBack}
              />
            )}
            <AppButton
              title={
                isLastStep
                  ? saving
                    ? "Збереження..."
                    : "Зберегти анкету"
                  : `Далі: ${PROFILE_STEPS[step + 1].title.toLowerCase()}`
              }
              onPress={isLastStep ? saveProfile : handleNext}
              disabled={saving}
              fullWidth={false}
              style={styles.footerNext}
            />
          </View>
        </View>
      </SafeAreaView>
    </Screen>
  );
}

const PROFILE_STEPS = [
  { key: "personal", title: "Про вас" },
  { key: "docs", title: "Документи" },
  { key: "car", title: "Авто" },
  { key: "photos", title: "Фото" },
];

const styles = StyleSheet.create({
  safeAreaContainer: { flex: 1, paddingTop: 24, backgroundColor: "#F1F6F2" },
  scroll: { flex: 1 },
  container: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 },
  appBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
    paddingRight: 16,
  },
  iconButton: { padding: 10 },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
    marginLeft: 4,
  },
  stepCounter: { fontSize: 14, fontWeight: "600", color: colors.textSecondary },
  steps: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 12,
  },
  stepItem: { flex: 1 },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 6 },
  stepBarOn: { backgroundColor: colors.green },
  stepLabel: { fontSize: 12, color: colors.textSecondary, textAlign: "center" },
  stepLabelOn: { color: colors.text, fontWeight: "700" },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  cardIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primary100,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  row: { flexDirection: "row", gap: 10 },
  col: { flex: 1 },
  colSmall: { flex: 0.6 },
  photoBlock: { marginTop: 12 },
  hint: { fontSize: 13, color: colors.textSecondary, marginTop: 4, lineHeight: 18 },
  footer: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
  },
  footerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  footerBack: { paddingHorizontal: 18 },
  footerNext: { flex: 1 },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FDE8E6",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  errorText: { flex: 1, fontSize: 14, color: colors.danger, fontWeight: "600" },
});
