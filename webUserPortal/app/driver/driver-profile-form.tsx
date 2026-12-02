"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import { portalPath } from "../portal-path";
import { VIcon } from "../customer/v-icon";

// Анкета водія на порталі: ті самі поля, кроки й перевірки, що в застосунку
// (mobile-app/src/screens/EditProfile.js). Зберігає POST /driver-profile/me
// (multipart, лише нові фото) і PUT /auth/profile (ім'я й телефон).

const TOKEN_KEY = "vango.webUserPortal.token";

type PhotoKey =
  | "innDocPhoto" | "passportPhotoMain" | "passportPhotoRegistration" | "driverLicensePhoto"
  | "vehicleTechPhoto" | "carPhotoFrontRight" | "carPhotoRearLeft" | "carPhotoInterior" | "selfiePhoto";
type Photo = { url?: string; file?: File; preview?: string };
type Fields = {
  fullName: string; phone: string; noInn: boolean; inn: string;
  passportSeries: string; passportNumber: string;
  driverLicenseSeries: string; driverLicenseNumber: string;
  vehicleTechSeries: string; vehicleTechNumber: string;
  carPlate: string; carMake: string; carModel: string; carYear: string;
  carLengthMm: string; carWidthMm: string; carHeightMm: string;
};

const EMPTY: Fields = {
  fullName: "", phone: "", noInn: false, inn: "",
  passportSeries: "", passportNumber: "", driverLicenseSeries: "", driverLicenseNumber: "",
  vehicleTechSeries: "", vehicleTechNumber: "", carPlate: "", carMake: "", carModel: "", carYear: "",
  carLengthMm: "", carWidthMm: "", carHeightMm: "",
};

export const PROFILE_STEPS = ["Про вас", "Документи", "Авто", "Фото"];

function photoUrl(value?: string | null) {
  if (!value) return undefined;
  if (/^https?:\/\//i.test(value) || value.startsWith("/uploads/")) return value;
  if (value.includes("/uploads/")) return `/uploads/${value.split("/uploads/").pop()}`;
  return value.startsWith("/") ? value : `/uploads/${value}`;
}

function digits(value: string) {
  return value.replace(/\D/g, "");
}

export function isCompleteUaPhone(value: string) {
  const d = digits(value);
  return d.length === 12 && d.startsWith("380");
}

function positiveInt(value: string) {
  const n = Number.parseInt(String(value || "").trim(), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Повідомлення про перше незаповнене поле кроку; null — крок заповнено.
export function validateDriverProfileStep(index: number, f: Fields, photos: Partial<Record<PhotoKey, Photo>>) {
  const filled = (v: string) => v.trim().length > 0;
  const has = (key: PhotoKey) => Boolean(photos[key]?.url || photos[key]?.file);
  if (index === 0) {
    if (!filled(f.fullName)) return "Вкажіть ПІБ";
    if (!filled(f.phone)) return "Вкажіть номер телефону";
    if (!isCompleteUaPhone(f.phone)) return "Некоректний номер телефону";
    if (!f.noInn && !filled(f.inn)) return "Вкажіть ІПН або поставте відмітку «Не маю ІПН»";
    if (f.noInn && !has("innDocPhoto")) return "Додайте підтвердження відсутності ІПН";
    return null;
  }
  if (index === 1) {
    if (!filled(f.passportNumber)) return "Вкажіть номер паспорта";
    if (!has("passportPhotoMain")) return "Додайте фото сторінки паспорта з фото";
    if (!has("passportPhotoRegistration")) return "Додайте фото сторінки прописки";
    if (!filled(f.driverLicenseNumber)) return "Вкажіть номер посвідчення водія";
    if (!has("driverLicensePhoto")) return "Додайте фото посвідчення водія";
    if (!filled(f.vehicleTechNumber)) return "Вкажіть номер техпаспорта";
    if (!has("vehicleTechPhoto")) return "Додайте фото техпаспорта";
    return null;
  }
  if (index === 2) {
    if (!filled(f.carPlate)) return "Вкажіть державний номер авто";
    if (!filled(f.carMake)) return "Вкажіть марку авто";
    if (!filled(f.carModel)) return "Вкажіть модель авто";
    const year = positiveInt(f.carYear);
    if (!year || year <= 1900) return "Вкажіть рік випуску авто";
    if (!positiveInt(f.carLengthMm)) return "Вкажіть довжину кузова, мм";
    if (!positiveInt(f.carWidthMm)) return "Вкажіть ширину кузова, мм";
    if (!positiveInt(f.carHeightMm)) return "Вкажіть висоту кузова, мм";
    return null;
  }
  if (index === 3) {
    if (!has("carPhotoFrontRight")) return "Додайте фото авто спереду справа";
    if (!has("carPhotoRearLeft")) return "Додайте фото авто ззаду справа";
    if (!has("carPhotoInterior")) return "Додайте фото кузова всередині";
    if (!has("selfiePhoto")) return "Додайте селфі";
    return null;
  }
  return null;
}

async function api<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: {
      ...(options.body && !isForm ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const message = (await response.text()).trim();
    throw new Error(message || `HTTP ${response.status}`);
  }
  const type = response.headers.get("content-type") || "";
  return (type.includes("application/json") ? await response.json() : null) as T;
}

function PhotoTile({ label, hint, photo, onPick }: { label: string; hint?: string; photo?: Photo; onPick: (file: File) => void }) {
  const src = photo?.preview || photo?.url;
  function change(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) onPick(file);
    event.target.value = "";
  }
  return <div className="profile-photo-field">
    <span className="profile-photo-label">{label} <em>· обов’язково</em></span>
    <label className={`profile-photo-tile${src ? " filled" : ""}`}>
      <input type="file" accept="image/*" onChange={change}/>
      {src ? <><img src={src} alt=""/><span><VIcon name="check" size={16}/>Додано · Замінити</span></> : <span><VIcon name="upload" size={18}/>Додати фото</span>}
    </label>
    {hint && <small>{hint}</small>}
  </div>;
}

export function DriverProfileForm({ notify }: { notify: (message: string) => void }) {
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [photos, setPhotos] = useState<Partial<Record<PhotoKey, Photo>>>({});
  const [step, setStep] = useState(0);
  // validation — перераховується на ходу; server — лишається до наступної дії.
  const [stepError, setStepError] = useState<{ text: string; kind: "validation" | "server" } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const topRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      let token = "";
      try { token = window.localStorage.getItem(TOKEN_KEY) || ""; } catch { token = ""; }
      if (!token) { window.location.href = portalPath("/"); return; }
      try {
        const [me, data] = await Promise.all([
          api<Record<string, any>>("/auth/me", token).catch(() => null),
          api<Record<string, any> | null>("/driver-profile/me", token).catch(() => null),
        ]);
        if (!active) return;
        const nameFromUser = [me?.lastName, me?.firstName, me?.patronymic].filter(Boolean).join(" ");
        setFields({
          fullName: nameFromUser || data?.fullName || me?.name || "",
          phone: data?.user?.phone || me?.phone || "",
          noInn: Boolean(data?.noInn),
          inn: data?.inn || "",
          passportSeries: data?.passportSeries || "",
          passportNumber: data?.passportNumber || "",
          driverLicenseSeries: data?.driverLicenseSeries || "",
          driverLicenseNumber: data?.driverLicenseNumber || "",
          vehicleTechSeries: data?.vehicleTechSeries || "",
          vehicleTechNumber: data?.vehicleTechNumber || "",
          carPlate: data?.carPlate || "",
          carMake: data?.carMake || "",
          carModel: data?.carModel || "",
          carYear: data?.carYear ? String(data.carYear) : "",
          carLengthMm: data?.carLengthMm ? String(data.carLengthMm) : "",
          carWidthMm: data?.carWidthMm ? String(data.carWidthMm) : "",
          carHeightMm: data?.carHeightMm ? String(data.carHeightMm) : "",
        });
        const keys: PhotoKey[] = ["innDocPhoto", "passportPhotoMain", "passportPhotoRegistration", "driverLicensePhoto", "vehicleTechPhoto", "carPhotoFrontRight", "carPhotoRearLeft", "carPhotoInterior"];
        const next: Partial<Record<PhotoKey, Photo>> = {};
        keys.forEach((key) => { const url = photoUrl(data?.[key]); if (url) next[key] = { url }; });
        const selfie = photoUrl(me?.selfiePhoto) || photoUrl(data?.selfiePhoto);
        if (selfie) next.selfiePhoto = { url: selfie };
        setPhotos(next);
      } catch (err) {
        if (active) setLoadError(err instanceof Error ? err.message : "Не вдалося завантажити анкету");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const set = (key: keyof Fields) => (event: ChangeEvent<HTMLInputElement>) => {
    const value = key === "noInn" ? event.target.checked : event.target.value;
    setFields((prev) => ({ ...prev, [key]: value }));
  };
  const setDigits = (key: keyof Fields, max?: number) => (event: ChangeEvent<HTMLInputElement>) => {
    const value = digits(event.target.value).slice(0, max);
    setFields((prev) => ({ ...prev, [key]: value }));
  };
  const pick = (key: PhotoKey) => (file: File) => {
    setPhotos((prev) => ({ ...prev, [key]: { ...prev[key], file, preview: URL.createObjectURL(file) } }));
  };

  function goTo(index: number) {
    setStepError(null);
    setStep(index);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function next() {
    const message = validateDriverProfileStep(step, fields, photos);
    if (message) { setStepError({ text: message, kind: "validation" }); return; }
    goTo(step + 1);
  }

  async function save() {
    if (saving) return;
    for (let i = 0; i < PROFILE_STEPS.length; i += 1) {
      const message = validateDriverProfileStep(i, fields, photos);
      if (message) { setStep(i); setStepError({ text: message, kind: "validation" }); return; }
    }
    let token = "";
    try { token = window.localStorage.getItem(TOKEN_KEY) || ""; } catch { token = ""; }
    if (!token) { window.location.href = portalPath("/"); return; }
    const fd = new FormData();
    fd.append("fullName", fields.fullName.trim());
    fd.append("noInn", fields.noInn ? "true" : "false");
    if (!fields.noInn) fd.append("inn", fields.inn.trim());
    (["passportSeries", "passportNumber", "driverLicenseSeries", "driverLicenseNumber", "vehicleTechSeries", "vehicleTechNumber", "carMake", "carModel", "carPlate"] as const)
      .forEach((key) => fd.append(key, fields[key].trim()));
    (["carYear", "carLengthMm", "carWidthMm", "carHeightMm"] as const)
      .forEach((key) => fd.append(key, String(positiveInt(fields[key]))));
    (Object.keys(photos) as PhotoKey[]).forEach((key) => {
      const file = photos[key]?.file;
      if (file) fd.append(key, file, file.name);
    });
    setSaving(true);
    setStepError(null);
    try {
      await api("/driver-profile/me", token, { method: "POST", body: fd });
      await api("/auth/profile", token, { method: "PUT", body: JSON.stringify({ name: fields.fullName.trim(), phone: fields.phone.trim() }) });
      notify("Анкету збережено");
      window.setTimeout(() => { window.location.href = portalPath("/driver/settings"); }, 900);
    } catch (err) {
      setStepError({ text: err instanceof Error ? err.message : "Не вдалося зберегти анкету", kind: "server" });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="customer-card customer-live-state">Завантаження анкети...</div>;
  if (loadError) return <div className="customer-card customer-live-state error">{loadError}</div>;

  const liveError = !stepError ? "" : stepError.kind === "server" ? stepError.text : validateDriverProfileStep(step, fields, photos) || "";
  const last = step === PROFILE_STEPS.length - 1;
  const section = (title: string, icon: string, body: React.ReactNode) => <section className="customer-card profile-step-card">
    <h3><span><VIcon name={icon} size={18}/></span>{title}</h3>
    {body}
  </section>;

  return <div className="driver-profile-steps" ref={topRef}>
    <ol className="profile-steps-bar">
      {PROFILE_STEPS.map((title, index) => <li key={title} className={index < step ? "done" : index === step ? "current" : ""}>
        <button type="button" onClick={() => goTo(index)} aria-current={index === step ? "step" : undefined}><i/><span>{index + 1}. {title}</span></button>
      </li>)}
    </ol>

    {step === 0 && <>
      {section("Про вас", "user", <div className="profile-grid">
        <label className="wide">ПІБ<input value={fields.fullName} onChange={set("fullName")} placeholder="Прізвище, ім’я, по батькові" autoComplete="name"/></label>
        <label className="wide">Номер телефону<input value={fields.phone} onChange={set("phone")} placeholder="+380XXXXXXXXX" inputMode="tel" autoComplete="tel"/></label>
      </div>)}
      {section("ІПН", "card", <div className="profile-grid">
        <label>ІПН<input value={fields.inn} onChange={setDigits("inn", 10)} placeholder="10 цифр" inputMode="numeric" disabled={fields.noInn}/></label>
        <label className="profile-check"><input type="checkbox" checked={fields.noInn} onChange={set("noInn")}/> Не маю ІПН</label>
        {fields.noInn && <div className="wide"><PhotoTile label="Сторінка паспорта про відмову від ІПН" photo={photos.innDocPhoto} onPick={pick("innDocPhoto")}/></div>}
      </div>)}
    </>}

    {step === 1 && <div className="profile-docs">
      {section("Паспорт", "list", <>
        <div className="profile-series"><label>Серія<input value={fields.passportSeries} onChange={set("passportSeries")} placeholder="АА"/></label><label>Номер<input value={fields.passportNumber} onChange={set("passportNumber")} placeholder="Номер"/></label></div>
        <small className="profile-hint">Для ID-картки серію не заповнюйте.</small>
        <PhotoTile label="Сторінка з фото" photo={photos.passportPhotoMain} onPick={pick("passportPhotoMain")}/>
        <PhotoTile label="Сторінка з пропискою" photo={photos.passportPhotoRegistration} onPick={pick("passportPhotoRegistration")}/>
      </>)}
      {section("Посвідчення водія", "card", <>
        <div className="profile-series"><label>Серія<input value={fields.driverLicenseSeries} onChange={set("driverLicenseSeries")} placeholder="ААА"/></label><label>Номер<input value={fields.driverLicenseNumber} onChange={set("driverLicenseNumber")} placeholder="Номер"/></label></div>
        <PhotoTile label="Фото посвідчення" photo={photos.driverLicensePhoto} onPick={pick("driverLicensePhoto")}/>
      </>)}
      {section("Техпаспорт авто", "list", <>
        <div className="profile-series"><label>Серія<input value={fields.vehicleTechSeries} onChange={set("vehicleTechSeries")} placeholder="ААА"/></label><label>Номер<input value={fields.vehicleTechNumber} onChange={set("vehicleTechNumber")} placeholder="Номер"/></label></div>
        <PhotoTile label="Фото техпаспорта" photo={photos.vehicleTechPhoto} onPick={pick("vehicleTechPhoto")}/>
      </>)}
    </div>}

    {step === 2 && <>
      {section("Автомобіль", "car", <div className="profile-grid">
        <label className="wide">Держномер<input value={fields.carPlate} onChange={set("carPlate")} placeholder="АА1234ВВ"/></label>
        <label>Марка<input value={fields.carMake} onChange={set("carMake")} placeholder="Fiat"/></label>
        <label>Модель<input value={fields.carModel} onChange={set("carModel")} placeholder="Ducato"/></label>
        <label>Рік випуску<input value={fields.carYear} onChange={setDigits("carYear", 4)} placeholder="2018" inputMode="numeric"/></label>
      </div>)}
      {section("Розміри кузова", "cube", <>
        <small className="profile-hint">Внутрішні розміри вантажного відсіку в міліметрах. За ними замовники бачать, чи вміститься вантаж.</small>
        <div className="profile-grid three">
          <label>Довжина, мм<input value={fields.carLengthMm} onChange={setDigits("carLengthMm")} placeholder="3000" inputMode="numeric"/></label>
          <label>Ширина, мм<input value={fields.carWidthMm} onChange={setDigits("carWidthMm")} placeholder="1700" inputMode="numeric"/></label>
          <label>Висота, мм<input value={fields.carHeightMm} onChange={setDigits("carHeightMm")} placeholder="1800" inputMode="numeric"/></label>
        </div>
      </>)}
    </>}

    {step === 3 && <>
      {section("Фото авто", "car", <div className="profile-photo-grid">
        <PhotoTile label="Спереду справа" hint="Щоб було видно номер і бік авто." photo={photos.carPhotoFrontRight} onPick={pick("carPhotoFrontRight")}/>
        <PhotoTile label="Ззаду справа" photo={photos.carPhotoRearLeft} onPick={pick("carPhotoRearLeft")}/>
        <PhotoTile label="Кузов всередині" photo={photos.carPhotoInterior} onPick={pick("carPhotoInterior")}/>
      </div>)}
      {section("Селфі", "user", <div className="profile-photo-grid">
        <PhotoTile label="Ваше фото" hint="Обличчя добре видно, без окулярів і головного убору." photo={photos.selfiePhoto} onPick={pick("selfiePhoto")}/>
      </div>)}
    </>}

    <div className="customer-card profile-steps-foot">
      {liveError && <p className="profile-step-error" role="alert"><VIcon name="alert" size={18}/>{liveError}</p>}
      <div>
        {step > 0 ? <button type="button" className="offer-link" onClick={() => goTo(step - 1)}>Назад</button> : <a className="offer-link" href={portalPath("/driver/settings")}>Скасувати</a>}
        <button type="button" className="customer-primary" onClick={last ? save : next} disabled={saving}>
          {last ? (saving ? "Збереження..." : "Зберегти анкету") : `Далі: ${PROFILE_STEPS[step + 1].toLowerCase()}`}
        </button>
      </div>
    </div>
  </div>;
}
