import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import {
  User,
  Smartphone,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  Hash,
  Banknote,
  Calendar,
  ArrowLeft,
  CheckCircle2,
  Phone,
  Mail,
  MapPin,
  BatteryCharging,
  ShieldCheck,
  Package,
  Truck,
  Building2,
  Compass,
  Check,
  Circle,
  History,
  CreditCard,
  FileText,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { api } from '@/services/api';
import { toast } from 'sonner';
import {
  validateNepalPhone,
  validateEmail,
  validateImeiOrSerial,
  validatePrice,
  validateDeviceModelName,
} from '@/lib/validation';
import { motion, AnimatePresence } from 'motion/react';
import { formatNPR } from '@/lib/format';
import { syncRepairToSupabase as syncRepairToRtdb } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { format, addMonths, addYears } from 'date-fns';
import ServiceSlipModal from '@/components/repair/ServiceSlipModal';
import SearchableCatalogCombobox, { ComboboxOption } from '@/components/repair/SearchableCatalogCombobox';
import {
  DEVICE_BRANDS,
  DEFAULT_DEVICE_BRAND,
  BRAND_DB_SEARCH_ALIASES,
  MANUFACTURER_CATALOG,
  resolveManufacturerKey,
  normalizeDeviceBrandOrDefault,
  formatIntakeDeviceLabel,
} from '@/lib/deviceCatalog';

const NEPAL_DISTRICTS = [
  'Kathmandu', 'Lalitpur', 'Bhaktapur', 'Morang', 'Sunsari', 'Jhapa', 'Kaski',
  'Chitwan', 'Rupandehi', 'Dhanusha', 'Parsa', 'Makwanpur', 'Banke', 'Kailali',
  'Kanchanpur', 'Nawalparasi', 'Mahottari', 'Sarlahi', 'Siraha', 'Bara', 'Rautahat',
  'Kavrepalanchok', 'Nuwakot', 'Dhading', 'Sindhupalchok', 'Tanahun', 'Gorkha',
  'Syangja', 'Palpa', 'Gulmi', 'Baglung', 'Dang', 'Surkhet', 'Bardiya',
];

const ACCESSORY_OPTIONS = [
  'No Accessories',
  'SIM Card',
  'SIM Tray',
  'Memory Card',
  'Cover / Case',
  'Charger Adapter',
  'Charging Cable',
  'Original Box',
  'Other',
];

const CONDITION_OPTIONS = [
  'Good (Minor Wear)',
  'Screen Damaged',
  'Back Glass Damaged',
  'Body / Frame Bent',
  'Water / Liquid Damage',
  'Dead / No Power',
  'Logo Stuck / Bootloop',
  'Other Physical Damage',
];

const COURIER_COMPANIES = [
  'Nepal Can Move (NCM)',
  'Sundar Courier',
  'Nepal Post / GPO',
  'Pathao Logistics',
  'Aramex Nepal',
  'DHL Express',
  'FedEx / TNT',
  'Gorkha Express',
  'Gaura Courier',
  'Other Courier',
];

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash' },
  { value: 'ESEWA', label: 'eSewa' },
  { value: 'KHALTI', label: 'Khalti' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer / Fonepay' },
  { value: 'CARD', label: 'Card / POS' },
  { value: 'OTHER', label: 'Other' },
] as const;

type IntakePaymentMethod = (typeof PAYMENT_METHODS)[number]['value'];

interface DeviceFormItem {
  id: string;
  deviceBrand: string;
  deviceModel: string;
  imeiNumber: string;
  deviceColor: string;
  selectedConditions: string[];
  otherConditionText: string;
  conditionNotes: string;
  problemDescription: string;
  selectedAccessories: string[];
  otherAccessoryText: string;
  estimatedCost: string;
  advancePaid: string;
  paymentMethod: IntakePaymentMethod;
  expectedCompletionDate: string;
  technicianId: string;
  priority: 'NORMAL' | 'MEDIUM' | 'HIGH' | 'URGENT';
  status: string;
  remarks: string;
  hasBatteryWarranty: boolean;
  batteryWarrantyPeriod: '6_MONTHS' | '1_YEAR' | '2_YEARS' | string;
  batteryType: string;
}

const createClientRequestId = () =>
  `intake-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const createInitialDevice = (): DeviceFormItem => ({
  id: `dev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  deviceBrand: DEFAULT_DEVICE_BRAND,
  deviceModel: '',
  imeiNumber: '',
  deviceColor: '',
  selectedConditions: ['Good (Minor Wear)'],
  otherConditionText: '',
  conditionNotes: '',
  problemDescription: '',
  selectedAccessories: ['No Accessories'],
  otherAccessoryText: '',
  estimatedCost: '',
  advancePaid: '0',
  paymentMethod: 'CASH',
  expectedCompletionDate: '',
  technicianId: '',
  priority: 'NORMAL',
  status: 'RECEIVED',
  remarks: '',
  hasBatteryWarranty: false,
  batteryWarrantyPeriod: '6_MONTHS',
  batteryType: 'Original Replacement Battery',
});

export default function NewRepair() {
  const [loading, setLoading] = useState(false);
  const submitInFlightRef = useRef(false);
  const clientRequestIdRef = useRef<string>(createClientRequestId());
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const navigate = useNavigate();
  const location = useLocation();

  const [isSlipModalOpen, setIsSlipModalOpen] = useState(false);
  const [savedSlipRepairs, setSavedSlipRepairs] = useState<any[]>([]);
  const [savedSlipCustomer, setSavedSlipCustomer] = useState<any>(null);

  const [receivingMethod, setReceivingMethod] = useState<'WALK_IN' | 'COURIER'>('WALK_IN');

  const [customer, setCustomer] = useState({
    id: '',
    customerId: '',
    name: '',
    phone: '',
    alternativePhone: '',
    email: '',
    district: 'Kathmandu',
    municipality: '',
    address: '',
    landmark: '',
    notes: '',
  });

  const [courierIn, setCourierIn] = useState({
    courierCompany: 'Nepal Can Move (NCM)',
    customCourierCompany: '',
    courierTrackingNumber: '',
    courierDate: format(new Date(), 'yyyy-MM-dd'),
    courierReceivedDate: format(new Date(), 'yyyy-MM-dd'),
    senderName: '',
    senderPhone: '',
    originDistrict: 'Kathmandu',
    originAddress: '',
    courierNotes: '',
  });

  const [matchedExistingCustomer, setMatchedExistingCustomer] = useState<any>(null);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchingCustomer, setSearchingCustomer] = useState(false);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const customerLookupRef = useRef<HTMLDivElement>(null);

  const [devices, setDevices] = useState<DeviceFormItem[]>([createInitialDevice()]);

  const manufacturerOptions: ComboboxOption[] = useMemo(
    () =>
      DEVICE_BRANDS.map((brand) => {
        const def = MANUFACTURER_CATALOG.find((m) => m.id === brand.value);
        const searchAliases = BRAND_DB_SEARCH_ALIASES[brand.value] || [];
        return {
          value: brand.value,
          label: brand.label,
          keywords: Array.from(
            new Set([
              brand.value,
              brand.label,
              ...searchAliases,
              ...(def?.aliases || []),
              ...(def?.keywords || []),
            ])
          ),
        };
      }),
    []
  );

  useEffect(() => {
    const fetchTechnicians = async () => {
      try {
        const staff = await api.get('/staff');
        const staffList = Array.isArray(staff) ? staff : staff?.users || staff?.data || [];
        const eligibleRoles = [
          'TECHNICIAN',
          'LEAD_TECHNICIAN',
          'HEAD_TECHNICIAN',
          'TECHNICAL_ASSISTANT',
          'TECH',
        ];
        const activeTechs = staffList.filter((u: any) => {
          const roleNorm = String(u.role || '')
            .toUpperCase()
            .replace(/\s+/g, '_')
            .trim();
          return (
            eligibleRoles.includes(roleNorm) &&
            u.isActive !== false &&
            u.accountStatus !== 'SUSPENDED' &&
            !u.deletedAt
          );
        });
        setTechnicians(activeTechs);
      } catch (err) {
        console.error('Failed to load technician staff list:', err);
      }
    };
    fetchTechnicians();

    if (location.state?.fromWarranty) {
      const w = location.state.fromWarranty;
      if (w.customerName) {
        setCustomer((prev) => ({
          ...prev,
          id: w.customerId || '',
          customerId: w.customer?.customerId || '',
          name: w.customerName || '',
          phone: w.customerPhone || '',
          email: w.customerEmail || '',
          address: w.customerAddress || '',
          district: w.customer?.district || 'Kathmandu',
          notes: `Warranty replacement for Warranty #${w.warrantyNumber} (Original Job #${w.repairNumber})`,
        }));
      }
      if (w.deviceModel) {
        setDevices([
          {
            id: `dev-${Date.now()}`,
            deviceBrand: resolveManufacturerKey(w.deviceBrand || DEFAULT_DEVICE_BRAND),
            deviceModel: w.deviceModel || '',
            imeiNumber: w.imeiNumber || '',
            deviceColor: '',
            selectedConditions: ['Good (Minor Wear)'],
            otherConditionText: '',
            conditionNotes: '',
            problemDescription: `Battery replacement under Warranty #${w.warrantyNumber}`,
            selectedAccessories: ['No Accessories'],
            otherAccessoryText: '',
            estimatedCost: '0',
            advancePaid: '0',
            paymentMethod: 'CASH',
            expectedCompletionDate: '',
            technicianId: '',
            priority: 'HIGH',
            status: 'RECEIVED',
            remarks: `Warranty Replacement: ${w.warrantyNumber}`,
            hasBatteryWarranty: true,
            batteryWarrantyPeriod: w.warrantyPeriod || '6_MONTHS',
            batteryType: w.batteryType || 'Original Replacement Battery',
          },
        ]);
        toast.info(`Pre-filled customer and device details from Warranty #${w.warrantyNumber}`);
      }
    }

    if (location.state?.fromCustomer) {
      const fc = location.state.fromCustomer;
      setCustomer({
        id: fc.id || '',
        customerId: fc.customerId || '',
        name: fc.name || '',
        phone: fc.phone || '',
        alternativePhone: fc.alternativePhone || '',
        email: fc.email || '',
        district: fc.district || 'Kathmandu',
        municipality: fc.municipality || '',
        address: fc.address || '',
        landmark: fc.landmark || '',
        notes: fc.notes || '',
      });
      setMatchedExistingCustomer(fc);
      toast.success(`Existing customer linked: ${fc.name} (${fc.customerId})`);
    }
  }, [location.state]);

  useEffect(() => {
    if (!showDropdown) return;
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (customerLookupRef.current && target && !customerLookupRef.current.contains(target)) {
        setShowDropdown(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showDropdown]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const regenerateClientRequestId = () => {
    clientRequestIdRef.current = createClientRequestId();
  };

  const handleCustomerPhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCustomer((prev) => ({ ...prev, phone: val }));
    clearFieldError('customerPhone');
    regenerateClientRequestId();

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    const clean = val.replace(/\D/g, '');
    if (clean.length >= 4) {
      setSearchingCustomer(true);
      searchDebounceRef.current = setTimeout(async () => {
        try {
          const results = await api.get(`/customers/lookup?phone=${encodeURIComponent(val)}`);
          setSearchResults(results || []);
          setShowDropdown(Boolean(results && results.length > 0));
          if (results && results.length > 0) {
            const exact = results.find((c: any) =>
              String(c.phone || '').replace(/\D/g, '').endsWith(clean.slice(-10))
            );
            setMatchedExistingCustomer(exact || results[0]);
          } else {
            setMatchedExistingCustomer(null);
          }
        } catch {
          setSearchResults([]);
          setMatchedExistingCustomer(null);
        } finally {
          setSearchingCustomer(false);
        }
      }, 250);
    } else {
      setSearchResults([]);
      setShowDropdown(false);
      setMatchedExistingCustomer(null);
      setSearchingCustomer(false);
    }
  };

  const handleCustomerNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCustomer((prev) => ({ ...prev, name: val }));
    clearFieldError('customerName');
    regenerateClientRequestId();

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (val.trim().length >= 3 && !customer.id) {
      searchDebounceRef.current = setTimeout(async () => {
        try {
          const results = await api.get(`/customers/lookup?name=${encodeURIComponent(val)}`);
          setSearchResults(results || []);
          setShowDropdown(Boolean(results && results.length > 0));
        } catch {
          setSearchResults([]);
        }
      }, 300);
    }
  };

  const selectExistingCustomer = (c: any) => {
    setCustomer({
      id: c.id,
      customerId: c.customerId,
      name: c.name,
      phone: c.phone,
      alternativePhone: c.alternativePhone || '',
      email: c.email || '',
      district: c.district || 'Kathmandu',
      municipality: c.municipality || '',
      address: c.address || '',
      landmark: c.landmark || '',
      notes: c.notes || '',
    });
    setMatchedExistingCustomer(null);
    setShowDropdown(false);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.customerName;
      delete next.customerPhone;
      delete next.customerAddress;
      delete next.customerEmail;
      delete next.customerAlternativePhone;
      return next;
    });
    regenerateClientRequestId();
    toast.success(`Linked existing customer: ${c.name} (${c.customerId})`);
  };

  const clearSelectedCustomer = () => {
    setCustomer({
      id: '',
      customerId: '',
      name: '',
      phone: '',
      alternativePhone: '',
      email: '',
      district: 'Kathmandu',
      municipality: '',
      address: '',
      landmark: '',
      notes: '',
    });
    setMatchedExistingCustomer(null);
    regenerateClientRequestId();
  };

  const handleDeviceChange = (index: number, field: keyof DeviceFormItem, value: any) => {
    regenerateClientRequestId();
    clearFieldError(`device_${index}_${String(field)}`);
    setDevices((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const handleManufacturerChange = (index: number, nextBrandRaw: string) => {
    const nextBrandId = resolveManufacturerKey(nextBrandRaw);
    regenerateClientRequestId();
    clearFieldError(`device_${index}_deviceBrand`);

    setDevices((prev) =>
      prev.map((dev, idx) => {
        if (idx !== index) return dev;
        return {
          ...dev,
          deviceBrand: nextBrandId,
        };
      })
    );
  };

  const toggleAccessory = (deviceIndex: number, accessory: string) => {
    regenerateClientRequestId();
    setDevices((prev) =>
      prev.map((dev, idx) => {
        if (idx !== deviceIndex) return dev;
        const currentList = dev.selectedAccessories || [];
        let newAccessories: string[];
        let newOtherText = dev.otherAccessoryText || '';

        if (accessory === 'No Accessories') {
          if (currentList.includes('No Accessories') && currentList.length === 1) {
            newAccessories = [];
            newOtherText = '';
          } else {
            newAccessories = ['No Accessories'];
            newOtherText = '';
          }
        } else {
          const withoutNoAcc = currentList.filter((a) => a !== 'No Accessories');
          if (withoutNoAcc.includes(accessory)) {
            newAccessories = withoutNoAcc.filter((a) => a !== accessory);
            if (accessory === 'Other') {
              newOtherText = '';
            }
          } else {
            newAccessories = [...withoutNoAcc, accessory];
          }
        }

        return {
          ...dev,
          selectedAccessories: newAccessories,
          otherAccessoryText: newOtherText,
        };
      })
    );
  };

  const toggleCondition = (deviceIndex: number, condition: string) => {
    regenerateClientRequestId();
    setDevices((prev) =>
      prev.map((dev, idx) => {
        if (idx !== deviceIndex) return dev;
        const currentList = dev.selectedConditions || [];
        let newConditions: string[];
        let newOtherText = dev.otherConditionText || '';

        if (condition === 'Good (Minor Wear)') {
          if (currentList.includes('Good (Minor Wear)') && currentList.length === 1) {
            newConditions = [];
            newOtherText = '';
          } else {
            newConditions = ['Good (Minor Wear)'];
            newOtherText = '';
          }
        } else {
          const withoutGood = currentList.filter((c) => c !== 'Good (Minor Wear)');
          if (withoutGood.includes(condition)) {
            newConditions = withoutGood.filter((c) => c !== condition);
            if (condition === 'Other Physical Damage') {
              newOtherText = '';
            }
          } else {
            newConditions = [...withoutGood, condition];
          }
        }

        return {
          ...dev,
          selectedConditions: newConditions,
          otherConditionText: newOtherText,
        };
      })
    );
  };

  const addAnotherDevice = () => {
    regenerateClientRequestId();
    setDevices((prev) => [...prev, createInitialDevice()]);
    toast.info(`Device #${devices.length + 1} added to intake form.`);
  };

  const removeDevice = (index: number) => {
    if (devices.length <= 1) {
      toast.error('At least one device is required for intake.');
      return;
    }
    regenerateClientRequestId();
    setDevices((prev) => prev.filter((_, idx) => idx !== index));
    toast.info('Device removed from intake.');
  };

  const totalEstimatedCost = devices.reduce((sum, d) => sum + Math.max(0, Number(d.estimatedCost) || 0), 0);
  const totalAdvancePaid = devices.reduce((sum, d) => sum + Math.max(0, Number(d.advancePaid) || 0), 0);
  const totalRemaining = Math.max(0, totalEstimatedCost - totalAdvancePaid);

  const calculateWarrantyExpiryPreview = (period: string) => {
    const reg = new Date();
    const str = String(period || '').toUpperCase();
    let exp: Date;
    if (str.includes('24') || str.includes('2_YEAR') || str.includes('2 YEAR') || str.includes('2YEAR')) {
      exp = addYears(reg, 2);
    } else if (str.includes('12') || str.includes('1_YEAR') || str.includes('1 YEAR') || str.includes('1YEAR')) {
      exp = addYears(reg, 1);
    } else {
      exp = addMonths(reg, 6);
    }
    return format(exp, 'dd MMMM yyyy');
  };

  const compileAccessoriesString = (d: DeviceFormItem) => {
    let list = [...(d.selectedAccessories || [])];
    if (list.includes('No Accessories') && list.length > 1) {
      list = list.filter((a) => a !== 'No Accessories');
    }
    if (list.length === 0 || (list.length === 1 && list[0] === 'No Accessories')) {
      return null;
    }
    if (list.includes('Other') && d.otherAccessoryText.trim()) {
      const idx = list.indexOf('Other');
      list[idx] = `Other (${d.otherAccessoryText.trim()})`;
    }
    return list.join(', ');
  };

  const compileConditionString = (d: DeviceFormItem) => {
    let list = [...(d.selectedConditions || [])];
    if (list.includes('Good (Minor Wear)') && list.length > 1) {
      list = list.filter((c) => c !== 'Good (Minor Wear)');
    }
    if (list.length === 0) {
      return 'Good (Minor Wear)';
    }
    if (list.includes('Other Physical Damage') && d.otherConditionText.trim()) {
      const idx = list.indexOf('Other Physical Damage');
      list[idx] = `Other (${d.otherConditionText.trim()})`;
    }
    return list.join(', ');
  };

  const validateIntakeForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!customer.name.trim()) {
      errors.customerName = 'Customer full name is required.';
    }

    if (!customer.phone.trim()) {
      errors.customerPhone = 'Primary phone number is required.';
    } else {
      const phoneVal = validateNepalPhone(customer.phone);
      if (!phoneVal.isValid) {
        errors.customerPhone = phoneVal.error || 'Enter a valid Nepali phone number.';
      }
    }

    if (!customer.address.trim()) {
      errors.customerAddress = 'Permanent address is required.';
    }

    if (customer.alternativePhone && customer.alternativePhone.trim()) {
      const secPhoneVal = validateNepalPhone(customer.alternativePhone);
      if (!secPhoneVal.isValid) {
        errors.customerAlternativePhone = secPhoneVal.error || 'Invalid secondary phone number.';
      }
    }

    if (customer.email && customer.email.trim()) {
      const emailVal = validateEmail(customer.email, false);
      if (!emailVal.isValid) {
        errors.customerEmail = emailVal.error || 'Enter a valid email address.';
      }
    }

    if (receivingMethod === 'COURIER') {
      const finalCourierCompany =
        courierIn.courierCompany === 'Other Courier'
          ? courierIn.customCourierCompany.trim()
          : courierIn.courierCompany.trim();

      if (!finalCourierCompany) {
        errors.courierCompany = 'Courier partner name is required.';
      }
      if (!courierIn.courierTrackingNumber.trim()) {
        errors.courierTrackingNumber = 'Courier tracking / consignment number is required.';
      }
    }

    for (let i = 0; i < devices.length; i++) {
      const d = devices[i];
      if (!d.deviceBrand || !d.deviceBrand.trim()) {
        errors[`device_${i}_deviceBrand`] = `Device #${i + 1}: Manufacturer is required.`;
      }
      const modelRes = validateDeviceModelName(d.deviceModel);
      if (!modelRes.isValid) {
        errors[`device_${i}_deviceModel`] = `Device #${i + 1}: ${modelRes.error}`;
      }

      if (d.imeiNumber.trim()) {
        const imeiRes = validateImeiOrSerial(d.imeiNumber, false);
        if (!imeiRes.isValid) {
          errors[`device_${i}_imeiNumber`] = imeiRes.error || 'Invalid IMEI or serial number.';
        }
      }

      if (d.estimatedCost !== '') {
        const estRes = validatePrice(d.estimatedCost, 'Estimated cost');
        if (!estRes.isValid) {
          errors[`device_${i}_estimatedCost`] = estRes.error || 'Invalid estimated cost.';
        }
      }

      if (d.advancePaid !== '') {
        const advRes = validatePrice(d.advancePaid, 'Advance deposit');
        if (!advRes.isValid) {
          errors[`device_${i}_advancePaid`] = advRes.error || 'Invalid advance deposit.';
        }
      }

      if (!d.problemDescription.trim()) {
        errors[`device_${i}_problemDescription`] = `Device #${i + 1}: Problem description is required.`;
      }
    }

    setFieldErrors(errors);

    const firstError = Object.values(errors)[0];
    if (firstError) {
      toast.error(firstError);
      return false;
    }

    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitInFlightRef.current || loading) return;
    if (!validateIntakeForm()) return;

    submitInFlightRef.current = true;
    setLoading(true);
    try {
      const finalCourierCompany =
        courierIn.courierCompany === 'Other Courier'
          ? courierIn.customCourierCompany.trim() || 'Courier Service'
          : courierIn.courierCompany;

      let finalRepairs: any[] = [];
      let finalCustomer: any = customer;
      const clientRequestId = clientRequestIdRef.current;

      if (devices.length === 1) {
        const dev = devices[0];
        const advanceAmt = dev.advancePaid === '' ? 0 : Number(dev.advancePaid);
        const payload = {
          clientRequestId,
          customerId: customer.id || undefined,
          customerName: customer.name.trim(),
          customerPhone: customer.phone.trim(),
          customerAlternativePhone: customer.alternativePhone.trim() || undefined,
          customerEmail: customer.email.trim() || undefined,
          customerDistrict: customer.district.trim() || undefined,
          customerMunicipality: customer.municipality.trim() || undefined,
          customerAddress: customer.address.trim() || undefined,
          customerLandmark: customer.landmark.trim() || undefined,
          customerNotes: customer.notes.trim() || undefined,
          deviceBrand: normalizeDeviceBrandOrDefault(dev.deviceBrand),
          deviceModel: dev.deviceModel.trim(),
          imeiNumber: dev.imeiNumber.trim() || undefined,
          deviceColor: dev.deviceColor.trim() || undefined,
          deviceCondition: compileConditionString(dev),
          conditionNotes: dev.conditionNotes.trim() || undefined,
          problemDescription: dev.problemDescription.trim(),
          accessoriesReceived: compileAccessoriesString(dev),
          estimatedCost: dev.estimatedCost === '' ? null : Number(dev.estimatedCost),
          advancePaid: advanceAmt,
          paymentMethod: advanceAmt > 0 ? dev.paymentMethod : undefined,
          technicianId: dev.technicianId || null,
          priority: dev.priority || 'NORMAL',
          status: dev.status || 'RECEIVED',
          expectedCompletionDate: dev.expectedCompletionDate
            ? new Date(dev.expectedCompletionDate).toISOString()
            : null,
          remarks: dev.remarks.trim() || undefined,
          hasBatteryWarranty: Boolean(dev.hasBatteryWarranty),
          batteryWarrantyPeriod: dev.hasBatteryWarranty
            ? dev.batteryWarrantyPeriod || '6_MONTHS'
            : null,
          batteryType: dev.hasBatteryWarranty
            ? dev.batteryType || 'Original Replacement Battery'
            : null,
          receivingMethod,
          isCourierIn: receivingMethod === 'COURIER',
          courierCompany: receivingMethod === 'COURIER' ? finalCourierCompany : undefined,
          courierTrackingNumber:
            receivingMethod === 'COURIER' ? courierIn.courierTrackingNumber.trim() : undefined,
          courierDate: receivingMethod === 'COURIER' ? courierIn.courierDate : undefined,
          courierReceivedDate:
            receivingMethod === 'COURIER' ? courierIn.courierReceivedDate : undefined,
          senderName:
            receivingMethod === 'COURIER'
              ? courierIn.senderName.trim() || customer.name.trim()
              : undefined,
          senderPhone:
            receivingMethod === 'COURIER'
              ? courierIn.senderPhone.trim() || customer.phone.trim()
              : undefined,
          originDistrict:
            receivingMethod === 'COURIER'
              ? courierIn.originDistrict || customer.district
              : undefined,
          originAddress:
            receivingMethod === 'COURIER'
              ? courierIn.originAddress.trim() || customer.address.trim()
              : undefined,
          courierNotes: receivingMethod === 'COURIER' ? courierIn.courierNotes.trim() : undefined,
        };

        const res = await api.post('/repairs', payload);
        await syncRepairToRtdb(res);
        toast.success(
          `Repair #${res.repairNumber} registered successfully for ${customer.name}!${
            res.batteryWarranty ? ` (Battery Warranty: ${res.batteryWarranty.warrantyNumber})` : ''
          }`
        );
        finalRepairs = [res];
        finalCustomer = res.customer || customer;
      } else {
        const payload = {
          clientRequestId,
          customer: {
            id: customer.id || undefined,
            name: customer.name.trim(),
            phone: customer.phone.trim(),
            alternativePhone: customer.alternativePhone.trim() || undefined,
            email: customer.email.trim() || undefined,
            district: customer.district.trim() || undefined,
            municipality: customer.municipality.trim() || undefined,
            address: customer.address.trim() || undefined,
            landmark: customer.landmark.trim() || undefined,
            notes: customer.notes.trim() || undefined,
          },
          devices: devices.map((dev) => {
            const advanceAmt = dev.advancePaid === '' ? 0 : Number(dev.advancePaid);
            return {
              deviceBrand: normalizeDeviceBrandOrDefault(dev.deviceBrand),
              deviceModel: dev.deviceModel.trim(),
              imeiNumber: dev.imeiNumber.trim() || undefined,
              deviceColor: dev.deviceColor.trim() || undefined,
              deviceCondition: compileConditionString(dev),
              conditionNotes: dev.conditionNotes.trim() || undefined,
              problemDescription: dev.problemDescription.trim(),
              accessoriesReceived: compileAccessoriesString(dev),
              estimatedCost: dev.estimatedCost === '' ? null : Number(dev.estimatedCost),
              advancePaid: advanceAmt,
              paymentMethod: advanceAmt > 0 ? dev.paymentMethod : undefined,
              technicianId: dev.technicianId || null,
              priority: dev.priority || 'NORMAL',
              status: dev.status || 'RECEIVED',
              expectedCompletionDate: dev.expectedCompletionDate
                ? new Date(dev.expectedCompletionDate).toISOString()
                : null,
              remarks: dev.remarks.trim() || undefined,
              hasBatteryWarranty: Boolean(dev.hasBatteryWarranty),
              batteryWarrantyPeriod: dev.hasBatteryWarranty
                ? dev.batteryWarrantyPeriod || '6_MONTHS'
                : null,
              batteryType: dev.hasBatteryWarranty
                ? dev.batteryType || 'Original Replacement Battery'
                : null,
              receivingMethod,
              isCourierIn: receivingMethod === 'COURIER',
              courierCompany: receivingMethod === 'COURIER' ? finalCourierCompany : undefined,
              courierTrackingNumber:
                receivingMethod === 'COURIER' ? courierIn.courierTrackingNumber.trim() : undefined,
              courierDate: receivingMethod === 'COURIER' ? courierIn.courierDate : undefined,
              courierReceivedDate:
                receivingMethod === 'COURIER' ? courierIn.courierReceivedDate : undefined,
              senderName:
                receivingMethod === 'COURIER'
                  ? courierIn.senderName.trim() || customer.name.trim()
                  : undefined,
              senderPhone:
                receivingMethod === 'COURIER'
                  ? courierIn.senderPhone.trim() || customer.phone.trim()
                  : undefined,
              originDistrict:
                receivingMethod === 'COURIER'
                  ? courierIn.originDistrict || customer.district
                  : undefined,
              originAddress:
                receivingMethod === 'COURIER'
                  ? courierIn.originAddress.trim() || customer.address.trim()
                  : undefined,
              courierNotes:
                receivingMethod === 'COURIER' ? courierIn.courierNotes.trim() : undefined,
            };
          }),
        };

        const res = await api.post('/repairs/batch', payload);
        finalRepairs = Array.isArray(res.repairs) ? res.repairs : res ? [res] : [];
        finalCustomer = res.customer || customer;
        for (const rep of finalRepairs) {
          await syncRepairToRtdb(rep).catch(() => {});
        }
        toast.success(`Successfully registered ${finalRepairs.length} devices for ${customer.name}!`);
      }

      setSavedSlipRepairs(finalRepairs);
      setSavedSlipCustomer(finalCustomer);
      setIsSlipModalOpen(true);
    } catch (err: any) {
      console.error('Submit error:', err);
      toast.error(err.message || 'Failed to register repair job(s)');
    } finally {
      submitInFlightRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-[1440px] min-[2400px]:max-w-[1800px] mx-auto px-3 min-[360px]:px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8 pb-20 overflow-x-clip">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Go back"
            onClick={() => navigate(-1)}
            className="rounded-full h-11 w-11 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <Breadcrumb className="min-w-0">
            <BreadcrumbList className="flex-wrap text-xs md:text-sm">
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={<Link to="/dashboard" />}
                  className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Dashboard
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="text-slate-400 dark:text-slate-600" />
              <BreadcrumbItem>
                <BreadcrumbLink
                  render={<Link to="/dashboard/repairs" />}
                  className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Repairs
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator className="text-slate-400 dark:text-slate-600" />
              <BreadcrumbItem>
                <BreadcrumbPage className="truncate font-semibold text-slate-800 dark:text-slate-200">
                  New Intake & Multi-Device Registration
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              New Repair Intake
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium leading-relaxed">
              Register walk-in or courier devices under unified customer profiles with unique repair numbers and warranty tracking.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge
              variant="outline"
              className="px-3 py-1.5 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 text-xs font-bold"
            >
              <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-blue-600 dark:text-blue-400" />
              Multi-Device & Courier Active
            </Badge>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-6 sm:space-y-8">
        <Card className="mts-surface-card rounded-2xl border-2 border-slate-200/90 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 overflow-hidden">
          <CardHeader className="mts-surface-secondary bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 p-4 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                  <Truck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Device Receiving Method</span>
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Select whether the customer delivered the device in person or sent it remotely through courier logistics.
                </CardDescription>
              </div>
              <Badge
                className={cn(
                  'px-3 py-1 font-bold text-xs shrink-0 self-start sm:self-auto',
                  receivingMethod === 'COURIER'
                    ? 'bg-amber-600 text-white'
                    : 'mts-btn-primary bg-slate-900 dark:bg-slate-800 text-white dark:text-slate-100 border border-transparent dark:border-slate-700'
                )}
              >
                {receivingMethod === 'COURIER' ? 'Courier Delivery' : 'Walk-in Customer'}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setReceivingMethod('WALK_IN')}
                className={cn(
                  'w-full text-left cursor-pointer rounded-2xl p-4 sm:p-5 border-2 transition-all flex items-start gap-3.5 sm:gap-4 min-h-[76px]',
                  receivingMethod === 'WALK_IN'
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/40 dark:border-blue-500 shadow-sm ring-2 ring-blue-500/10'
                    : 'mts-surface-card border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                )}
              >
                <div
                  className={cn(
                    'p-3 rounded-xl shrink-0 transition-colors',
                    receivingMethod === 'WALK_IN'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <User className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                      Walk-in Customer
                    </span>
                    {receivingMethod === 'WALK_IN' && (
                      <Badge className="bg-blue-600 text-white text-[10px] px-1.5 py-0.5">
                        Selected
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Customer visited MTS Lab in person to hand over the device at our New Road service counter.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setReceivingMethod('COURIER')}
                className={cn(
                  'w-full text-left cursor-pointer rounded-2xl p-4 sm:p-5 border-2 transition-all flex items-start gap-3.5 sm:gap-4 min-h-[76px]',
                  receivingMethod === 'COURIER'
                    ? 'border-amber-500 bg-amber-50/40 dark:bg-amber-950/40 dark:border-amber-500 shadow-sm ring-2 ring-amber-400/20'
                    : 'mts-surface-card border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                )}
              >
                <div
                  className={cn(
                    'p-3 rounded-xl shrink-0 transition-colors',
                    receivingMethod === 'COURIER'
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  )}
                >
                  <Package className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                      Courier / Remote District
                    </span>
                    {receivingMethod === 'COURIER' && (
                      <Badge className="bg-amber-500 text-white text-[10px] px-1.5 py-0.5">
                        Courier Mode
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Customer sent smartphone from another district/city via courier parcel (NCM, Sundar, Pathao, Post, etc.).
                  </p>
                </div>
              </button>
            </div>
          </CardContent>
        </Card>

        <AnimatePresence>
          {receivingMethod === 'COURIER' && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
            >
              <Card className="mts-surface-card rounded-2xl border-2 border-amber-300 dark:border-amber-700/60 shadow-md bg-white dark:bg-slate-900 overflow-hidden">
                <CardHeader className="bg-amber-50/80 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/60 p-4 sm:p-6">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 bg-amber-500 text-white rounded-xl shadow-xs shrink-0">
                      <Package className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-base sm:text-lg font-bold text-amber-950 dark:text-amber-100">
                        Incoming Courier Consignment Details
                      </CardTitle>
                      <CardDescription className="text-xs sm:text-sm text-amber-800 dark:text-amber-300">
                        Record the courier partner, consignment tracking number, and sender details for remote accountability.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-6 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Courier Partner <span className="text-rose-500">*</span>
                      </Label>
                      <Select
                        value={courierIn.courierCompany}
                        onValueChange={(v) => {
                          setCourierIn((prev) => ({ ...prev, courierCompany: v }));
                          clearFieldError('courierCompany');
                        }}
                      >
                        <SelectTrigger className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold text-sm text-slate-900 dark:text-white">
                          <SelectValue placeholder="Select Courier" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl shadow-xl">
                          {COURIER_COMPANIES.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {courierIn.courierCompany === 'Other Courier' && (
                        <Input
                          placeholder="Specify Courier Name"
                          value={courierIn.customCourierCompany}
                          onChange={(e) => {
                            setCourierIn((prev) => ({
                              ...prev,
                              customCourierCompany: e.target.value,
                            }));
                            clearFieldError('courierCompany');
                          }}
                          className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs mt-1.5"
                          required
                        />
                      )}
                      {fieldErrors.courierCompany && (
                        <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          {fieldErrors.courierCompany}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Consignment / Tracking # <span className="text-rose-500">*</span>
                      </Label>
                      <div className="relative">
                        <Hash className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                        <Input
                          placeholder="e.g. SCN-982341, TRK-10293"
                          value={courierIn.courierTrackingNumber}
                          onChange={(e) => {
                            setCourierIn((prev) => ({
                              ...prev,
                              courierTrackingNumber: e.target.value,
                            }));
                            clearFieldError('courierTrackingNumber');
                          }}
                          aria-invalid={Boolean(fieldErrors.courierTrackingNumber)}
                          className={cn(
                            'min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-sm font-bold text-slate-900 dark:text-white',
                            fieldErrors.courierTrackingNumber && 'border-rose-500 dark:border-rose-500'
                          )}
                          required
                        />
                      </div>
                      {fieldErrors.courierTrackingNumber && (
                        <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                          {fieldErrors.courierTrackingNumber}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Sender Dispatch Date
                      </Label>
                      <div className="relative">
                        <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                        <Input
                          type="date"
                          value={courierIn.courierDate}
                          onChange={(e) =>
                            setCourierIn((prev) => ({ ...prev, courierDate: e.target.value }))
                          }
                          className="min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Lab Received Date
                      </Label>
                      <div className="relative">
                        <Calendar className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                        <Input
                          type="date"
                          value={courierIn.courierReceivedDate}
                          onChange={(e) =>
                            setCourierIn((prev) => ({
                              ...prev,
                              courierReceivedDate: e.target.value,
                            }))
                          }
                          className="min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Sender Name (on Package)
                      </Label>
                      <Input
                        placeholder="Leave blank to use customer name"
                        value={courierIn.senderName}
                        onChange={(e) =>
                          setCourierIn((prev) => ({ ...prev, senderName: e.target.value }))
                        }
                        className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Sender Phone (on Package)
                      </Label>
                      <Input
                        placeholder="Leave blank to use customer phone"
                        value={courierIn.senderPhone}
                        onChange={(e) =>
                          setCourierIn((prev) => ({ ...prev, senderPhone: e.target.value }))
                        }
                        className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Origin District
                      </Label>
                      <Select
                        value={courierIn.originDistrict}
                        onValueChange={(v) =>
                          setCourierIn((prev) => ({ ...prev, originDistrict: v }))
                        }
                      >
                        <SelectTrigger className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold">
                          <SelectValue placeholder="Select Origin District" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl shadow-xl max-h-60">
                          {NEPAL_DISTRICTS.map((d) => (
                            <SelectItem key={d} value={d}>
                              {d}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Courier Package Notes
                      </Label>
                      <Input
                        placeholder="e.g. Bubble wrapped, sealed box"
                        value={courierIn.courierNotes}
                        onChange={(e) =>
                          setCourierIn((prev) => ({ ...prev, courierNotes: e.target.value }))
                        }
                        className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>

        <Card className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 shadow-md bg-white dark:bg-slate-900 overflow-visible">
          <CardHeader className="mts-surface-secondary bg-slate-50/70 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800 p-4 sm:p-6 rounded-t-2xl">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={cn(
                    'p-2.5 rounded-xl text-white shadow-sm shrink-0',
                    customer.id ? 'bg-emerald-600' : 'bg-slate-900 dark:bg-slate-800'
                  )}
                >
                  <User className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                    <span>Customer Identification</span>
                    {customer.id && (
                      <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 font-mono text-[10px] px-2 py-0.5">
                        <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600 dark:text-emerald-400" />
                        {customer.customerId}
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {customer.id
                      ? 'Existing customer profile linked — this repair will be added to their history.'
                      : 'Entering phone number searches the database to reuse existing profile and prevent duplicate records.'}
                  </CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-6 space-y-4">
            {matchedExistingCustomer && !customer.id && (
              <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex flex-col md:flex-row md:items-center justify-between gap-3 animate-in fade-in duration-200">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                    <User className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-2 flex-wrap">
                      <span>Existing Customer Found:</span>
                      <span className="text-slate-900 dark:text-white font-extrabold">
                        {matchedExistingCustomer.name}
                      </span>
                      <Badge
                        variant="outline"
                        className="bg-white dark:bg-slate-800 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-700 text-[10px] font-mono"
                      >
                        {matchedExistingCustomer.customerId}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-blue-700 dark:text-blue-300 truncate">
                      Phone: {matchedExistingCustomer.phone} •{' '}
                      {matchedExistingCustomer.address || matchedExistingCustomer.district || 'Nepal'} •{' '}
                      {matchedExistingCustomer.repairs?.length ||
                        matchedExistingCustomer.totalRepairs ||
                        0}{' '}
                      previous repairs
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => selectExistingCustomer(matchedExistingCustomer)}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs min-h-[44px] md:min-h-[36px] px-3.5 rounded-lg shadow-xs cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 mr-1" />
                    Use Existing Customer
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMatchedExistingCustomer(null)}
                    className="min-h-[44px] md:min-h-[36px] px-3 text-xs text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            )}

            {customer.id && (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-lg shrink-0 shadow-sm">
                    {customer.name?.charAt(0)?.toUpperCase() || 'C'}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                        {customer.name}
                      </span>
                      <Badge className="text-[9px] px-1.5 py-0.5 bg-emerald-600 text-white font-bold border-0">
                        Existing Customer
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                      <span className="text-xs font-mono text-emerald-700 dark:text-emerald-300">
                        {customer.phone}
                      </span>
                      <span className="text-xs font-mono text-emerald-500 dark:text-emerald-400">
                        {customer.customerId}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/dashboard/customers/${customer.id}`)}
                    className="min-h-[44px] md:min-h-[36px] px-3 text-xs font-bold border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 rounded-xl cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 mr-1.5" />
                    View History
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearSelectedCustomer}
                    className="min-h-[44px] md:min-h-[36px] px-3 text-xs text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl cursor-pointer"
                  >
                    Unlink
                  </Button>
                </div>
              </div>
            )}

            <div ref={customerLookupRef} className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="space-y-1.5 relative">
                <Label htmlFor="customer-phone-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Customer Primary Phone <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    id="customer-phone-input"
                    type="tel"
                    inputMode="tel"
                    placeholder="98XXXXXXXX"
                    value={customer.phone}
                    onChange={handleCustomerPhoneChange}
                    aria-invalid={Boolean(fieldErrors.customerPhone)}
                    className={cn(
                      'mts-input-surface min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm font-semibold',
                      fieldErrors.customerPhone && 'border-rose-500 dark:border-rose-500'
                    )}
                    required
                  />
                  {searchingCustomer && (
                    <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-slate-400 dark:text-slate-500" />
                  )}
                </div>
                {fieldErrors.customerPhone && (
                  <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {fieldErrors.customerPhone}
                  </p>
                )}

                {showDropdown && searchResults.length > 0 && (
                  <div className="mts-modal-surface absolute top-full left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl z-50 overflow-hidden divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                    <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                      <span>Existing Customers Found</span>
                      <button
                        type="button"
                        onClick={() => setShowDropdown(false)}
                        className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    {searchResults.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => selectExistingCustomer(c)}
                        className="w-full min-h-[44px] px-3.5 py-2.5 text-left hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-white text-sm truncate">
                            {c.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                            {c.phone} • {c.customerId}
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 shrink-0"
                        >
                          {c.repairs?.length || 0} repairs
                        </Badge>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="customer-name-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Customer Full Name <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    id="customer-name-input"
                    placeholder="e.g. Ram Sharma"
                    value={customer.name}
                    onChange={handleCustomerNameChange}
                    aria-invalid={Boolean(fieldErrors.customerName)}
                    className={cn(
                      'min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm font-semibold',
                      fieldErrors.customerName && 'border-rose-500 dark:border-rose-500'
                    )}
                    required
                  />
                </div>
                {fieldErrors.customerName && (
                  <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {fieldErrors.customerName}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Alternative Phone / WhatsApp
                </Label>
                <div className="relative">
                  <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    type="tel"
                    inputMode="tel"
                    placeholder="Optional secondary phone"
                    value={customer.alternativePhone}
                    onChange={(e) => {
                      setCustomer((prev) => ({ ...prev, alternativePhone: e.target.value }));
                      clearFieldError('customerAlternativePhone');
                      regenerateClientRequestId();
                    }}
                    aria-invalid={Boolean(fieldErrors.customerAlternativePhone)}
                    className={cn(
                      'min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm font-medium',
                      fieldErrors.customerAlternativePhone && 'border-rose-500 dark:border-rose-500'
                    )}
                  />
                </div>
                {fieldErrors.customerAlternativePhone && (
                  <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {fieldErrors.customerAlternativePhone}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Email Address
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    type="email"
                    placeholder="customer@example.com"
                    value={customer.email}
                    onChange={(e) => {
                      setCustomer((prev) => ({ ...prev, email: e.target.value }));
                      clearFieldError('customerEmail');
                      regenerateClientRequestId();
                    }}
                    aria-invalid={Boolean(fieldErrors.customerEmail)}
                    className={cn(
                      'min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm',
                      fieldErrors.customerEmail && 'border-rose-500 dark:border-rose-500'
                    )}
                  />
                </div>
                {fieldErrors.customerEmail && (
                  <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {fieldErrors.customerEmail}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  District <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={customer.district}
                  onValueChange={(v) => {
                    setCustomer((prev) => ({ ...prev, district: v }));
                    regenerateClientRequestId();
                  }}
                >
                  <SelectTrigger className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold text-sm">
                    <SelectValue placeholder="Select District" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl shadow-xl max-h-60">
                    {NEPAL_DISTRICTS.map((d) => (
                      <SelectItem key={d} value={d}>
                        {d}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Municipality / City
                </Label>
                <div className="relative">
                  <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    placeholder="e.g. Kathmandu Metro, Pokhara Ward 5"
                    value={customer.municipality}
                    onChange={(e) => {
                      setCustomer((prev) => ({ ...prev, municipality: e.target.value }));
                      regenerateClientRequestId();
                    }}
                    className="min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="customer-address-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Full Permanent Address <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    id="customer-address-input"
                    placeholder="e.g. New Road, Kathmandu"
                    value={customer.address}
                    onChange={(e) => {
                      setCustomer((prev) => ({ ...prev, address: e.target.value }));
                      clearFieldError('customerAddress');
                      regenerateClientRequestId();
                    }}
                    aria-invalid={Boolean(fieldErrors.customerAddress)}
                    className={cn(
                      'min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm',
                      fieldErrors.customerAddress && 'border-rose-500 dark:border-rose-500'
                    )}
                    required
                  />
                </div>
                {fieldErrors.customerAddress && (
                  <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {fieldErrors.customerAddress}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Landmark / Delivery Direction
                </Label>
                <div className="relative">
                  <Compass className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <Input
                    placeholder="e.g. Opposite Sankata Temple"
                    value={customer.landmark}
                    onChange={(e) => {
                      setCustomer((prev) => ({ ...prev, landmark: e.target.value }));
                      regenerateClientRequestId();
                    }}
                    className="min-h-[44px] h-11 pl-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5 md:col-span-2 xl:col-span-4">
                <Label htmlFor="customer-notes-input" className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                  <span>Customer / Intake Profile Notes</span>
                </Label>
                <Input
                  id="customer-notes-input"
                  placeholder="Optional customer preferences, billing notes, or warranty references..."
                  value={customer.notes}
                  onChange={(e) => {
                    setCustomer((prev) => ({ ...prev, notes: e.target.value }));
                    regenerateClientRequestId();
                  }}
                  className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-sm"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8 items-start">
          <div className="xl:col-span-8 space-y-6 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Smartphone className="w-5 h-5 text-slate-800 dark:text-slate-200 shrink-0" />
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate">
                  Devices in this Intake ({devices.length})
                </h2>
              </div>

              <Button
                type="button"
                onClick={addAnotherDevice}
                variant="outline"
                className="mts-btn-secondary min-h-[44px] rounded-xl border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-bold hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Add Another Device</span>
              </Button>
            </div>

            <div className="space-y-6">
              {devices.map((device, idx) => {
                const headerLabel = formatIntakeDeviceLabel(device.deviceBrand, device.deviceModel);

                return (
                  <motion.div
                    key={device.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <Card className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 shadow-md bg-white dark:bg-slate-900 overflow-visible relative">
                      <div className="bg-slate-900 dark:bg-slate-950 text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 border-b border-slate-800 rounded-t-2xl">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-inner shrink-0">
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <span className="font-bold text-sm block truncate">
                              Device #{idx + 1}: {headerLabel}
                            </span>
                            {device.problemDescription && (
                              <p className="text-[11px] text-slate-300 truncate max-w-md">
                                Issue: {device.problemDescription}
                              </p>
                            )}
                          </div>
                        </div>

                        {devices.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeDevice(idx)}
                            className="text-rose-300 hover:text-rose-100 hover:bg-rose-950/50 min-h-[40px] px-2.5 text-xs font-semibold rounded-lg cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5 mr-1" />
                            Remove
                          </Button>
                        )}
                      </div>

                      <CardContent className="p-4 sm:p-6 space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4">
                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor={`device-brand-${idx}`} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Manufacturer / Brand <span className="text-rose-500">*</span>
                            </Label>
                            <SearchableCatalogCombobox
                              id={`device-brand-${idx}`}
                              value={resolveManufacturerKey(device.deviceBrand)}
                              onChange={(val) => handleManufacturerChange(idx, val)}
                              options={manufacturerOptions}
                              placeholder="Select manufacturer"
                              searchPlaceholder="Search brand (e.g. iPhone, Samsung, TECNO)..."
                              emptyMessage="No matching manufacturer found"
                              ariaLabel={`Device ${idx + 1} Manufacturer`}
                              ariaInvalid={Boolean(fieldErrors[`device_${idx}_deviceBrand`])}
                            />
                            {fieldErrors[`device_${idx}_deviceBrand`] && (
                              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                                {fieldErrors[`device_${idx}_deviceBrand`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor={`device-model-${idx}`} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Model Name <span className="text-rose-500">*</span>
                            </Label>
                            <Input
                              id={`device-model-${idx}`}
                              type="text"
                              autoComplete="off"
                              autoCapitalize="words"
                              maxLength={120}
                              placeholder="Enter device model (e.g. Galaxy S25 Ultra)"
                              value={device.deviceModel}
                              onChange={(e) =>
                                handleDeviceChange(idx, 'deviceModel', e.target.value)
                              }
                              aria-invalid={Boolean(fieldErrors[`device_${idx}_deviceModel`])}
                              className={cn(
                                'w-full min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm font-semibold',
                                fieldErrors[`device_${idx}_deviceModel`] &&
                                  'border-rose-500 dark:border-rose-500 focus-visible:ring-rose-500/30'
                              )}
                              required
                            />
                            {fieldErrors[`device_${idx}_deviceModel`] && (
                              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                                {fieldErrors[`device_${idx}_deviceModel`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor={`device-imei-${idx}`} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              IMEI / Serial No.
                            </Label>
                            <div className="relative">
                              <Hash className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                              <Input
                                id={`device-imei-${idx}`}
                                placeholder="15-digit IMEI or Serial"
                                value={device.imeiNumber}
                                onChange={(e) =>
                                  handleDeviceChange(idx, 'imeiNumber', e.target.value)
                                }
                                aria-invalid={Boolean(fieldErrors[`device_${idx}_imeiNumber`])}
                                className={cn(
                                  'min-h-[44px] h-11 pl-9 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-mono text-xs font-bold',
                                  fieldErrors[`device_${idx}_imeiNumber`] &&
                                    'border-rose-500 dark:border-rose-500'
                                )}
                              />
                            </div>
                            {fieldErrors[`device_${idx}_imeiNumber`] && (
                              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                                {fieldErrors[`device_${idx}_imeiNumber`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5 min-w-0">
                            <Label htmlFor={`device-color-${idx}`} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Device Color
                            </Label>
                            <Input
                              id={`device-color-${idx}`}
                              placeholder="e.g. Titanium Black, Purple"
                              value={device.deviceColor}
                              onChange={(e) =>
                                handleDeviceChange(idx, 'deviceColor', e.target.value)
                              }
                              className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium"
                            />
                          </div>
                        </div>

                        <div className="space-y-3 p-4 sm:p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                            <Label className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                              <span>Device Physical Condition Upon Intake</span>
                              <span className="text-rose-500">*</span>
                            </Label>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                              Select all conditions detected (Good is exclusive)
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2 pt-1">
                            {CONDITION_OPTIONS.map((c) => {
                              const isSelected = device.selectedConditions?.includes(c);
                              return (
                                <button
                                  key={c}
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    toggleCondition(idx, c);
                                  }}
                                  className={cn(
                                    'inline-flex items-center gap-2 min-h-[44px] md:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-all duration-150 cursor-pointer select-none active:scale-[0.98]',
                                    isSelected
                                      ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-500 shadow-sm ring-2 ring-slate-900/10 dark:ring-blue-500/20'
                                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100/80 dark:hover:bg-slate-700 shadow-2xs'
                                  )}
                                >
                                  {isSelected ? (
                                    <Check className="w-3.5 h-3.5 text-white shrink-0 stroke-[2.5] pointer-events-none" />
                                  ) : (
                                    <Circle className="w-3.5 h-3.5 text-slate-300 dark:text-slate-500 shrink-0 stroke-[2] pointer-events-none" />
                                  )}
                                  <span className="pointer-events-none">{c}</span>
                                </button>
                              );
                            })}
                          </div>

                          {device.selectedConditions?.includes('Other Physical Damage') && (
                            <Input
                              placeholder="Describe custom damage or physical condition..."
                              value={device.otherConditionText || ''}
                              onChange={(e) =>
                                handleDeviceChange(idx, 'otherConditionText', e.target.value)
                              }
                              className="min-h-[44px] h-11 rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs mt-2"
                            />
                          )}

                          <div className="pt-1">
                            <Input
                              placeholder="Additional Condition Notes (e.g. camera lens glass scratched, speaker grill clogged)"
                              value={device.conditionNotes || ''}
                              onChange={(e) =>
                                handleDeviceChange(idx, 'conditionNotes', e.target.value)
                              }
                              className="min-h-[44px] h-11 rounded-xl bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs placeholder:text-slate-400 dark:placeholder:text-slate-500"
                            />
                          </div>
                        </div>

                        <div className="space-y-3 p-4 sm:p-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                            <Label className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Package className="w-4 h-4 text-amber-600 shrink-0" />
                              <span>Accessories Received with Device</span>
                            </Label>
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                              Recorded for accountability (No Accessories is exclusive)
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-2 pt-1">
                            {ACCESSORY_OPTIONS.map((acc) => {
                              const isSelected = device.selectedAccessories?.includes(acc);
                              return (
                                <button
                                  key={acc}
                                  type="button"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    toggleAccessory(idx, acc);
                                  }}
                                  className={cn(
                                    'inline-flex items-center gap-2 min-h-[44px] md:min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-all duration-150 cursor-pointer select-none active:scale-[0.98]',
                                    isSelected
                                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm ring-2 ring-blue-600/10 dark:ring-blue-500/20'
                                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100/80 dark:hover:bg-slate-700 shadow-2xs'
                                  )}
                                >
                                  {isSelected ? (
                                    <Check className="w-3.5 h-3.5 text-white shrink-0 stroke-[2.5] pointer-events-none" />
                                  ) : (
                                    <Circle className="w-3.5 h-3.5 text-slate-300 dark:text-slate-500 shrink-0 stroke-[2] pointer-events-none" />
                                  )}
                                  <span className="pointer-events-none">{acc}</span>
                                </button>
                              );
                            })}
                          </div>

                          {device.selectedAccessories?.includes('Other') && (
                            <Input
                              placeholder="Specify other accessory received (e.g. Stylus pen, MagSafe wallet)..."
                              value={device.otherAccessoryText || ''}
                              onChange={(e) =>
                                handleDeviceChange(idx, 'otherAccessoryText', e.target.value)
                              }
                              className="min-h-[44px] h-11 rounded-xl bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-xs mt-2"
                            />
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <Label htmlFor={`device-problem-${idx}`} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Problem / Customer Description <span className="text-rose-500">*</span>
                            </Label>
                            <Textarea
                              id={`device-problem-${idx}`}
                              rows={3}
                              placeholder="e.g. Display cracked, touch not responding on lower half, battery drains in 2 hours."
                              value={device.problemDescription}
                              onChange={(e) =>
                                handleDeviceChange(idx, 'problemDescription', e.target.value)
                              }
                              aria-invalid={Boolean(
                                fieldErrors[`device_${idx}_problemDescription`]
                              )}
                              className={cn(
                                'rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-xs font-medium',
                                fieldErrors[`device_${idx}_problemDescription`] &&
                                  'border-rose-500 dark:border-rose-500'
                              )}
                              required
                            />
                            {fieldErrors[`device_${idx}_problemDescription`] && (
                              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                                {fieldErrors[`device_${idx}_problemDescription`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor={`device-remarks-${idx}`} className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Internal Lab Remarks / Instructions
                            </Label>
                            <Textarea
                              id={`device-remarks-${idx}`}
                              rows={3}
                              placeholder="e.g. Customer requested original OLED panel; test front camera after assembly."
                              value={device.remarks}
                              onChange={(e) => handleDeviceChange(idx, 'remarks', e.target.value)}
                              className="rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 text-slate-900 dark:text-white text-xs font-medium"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                          <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Estimated Cost (Rs.)
                            </Label>
                            <div className="relative">
                              <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                inputMode="decimal"
                                placeholder="0"
                                value={device.estimatedCost}
                                onChange={(e) =>
                                  handleDeviceChange(idx, 'estimatedCost', e.target.value)
                                }
                                aria-invalid={Boolean(fieldErrors[`device_${idx}_estimatedCost`])}
                                className={cn(
                                  'min-h-[44px] h-11 pl-9 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white font-bold font-mono tabular-nums text-sm',
                                  fieldErrors[`device_${idx}_estimatedCost`] &&
                                    'border-rose-500 dark:border-rose-500'
                                )}
                              />
                            </div>
                            {fieldErrors[`device_${idx}_estimatedCost`] && (
                              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                                {fieldErrors[`device_${idx}_estimatedCost`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Advance Deposit (Rs.)
                            </Label>
                            <div className="relative">
                              <Banknote className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                inputMode="decimal"
                                placeholder="0"
                                value={device.advancePaid}
                                onChange={(e) =>
                                  handleDeviceChange(idx, 'advancePaid', e.target.value)
                                }
                                aria-invalid={Boolean(fieldErrors[`device_${idx}_advancePaid`])}
                                className={cn(
                                  'min-h-[44px] h-11 pl-9 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold font-mono tabular-nums text-sm text-emerald-700 dark:text-emerald-400',
                                  fieldErrors[`device_${idx}_advancePaid`] &&
                                    'border-rose-500 dark:border-rose-500'
                                )}
                              />
                            </div>
                            {fieldErrors[`device_${idx}_advancePaid`] && (
                              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                                {fieldErrors[`device_${idx}_advancePaid`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                              <CreditCard className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                              <span>Deposit Payment Method</span>
                            </Label>
                            <Select
                              value={device.paymentMethod || 'CASH'}
                              disabled={(Number(device.advancePaid) || 0) <= 0}
                              onValueChange={(v) =>
                                handleDeviceChange(idx, 'paymentMethod', v as IntakePaymentMethod)
                              }
                            >
                              <SelectTrigger className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold">
                                <SelectValue placeholder="Payment Method" />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl shadow-xl">
                                {PAYMENT_METHODS.map((pm) => (
                                  <SelectItem key={pm.value} value={pm.value} className="text-xs font-semibold">
                                    {pm.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Queue Priority
                            </Label>
                            <Select
                              value={device.priority || 'NORMAL'}
                              onValueChange={(v) => handleDeviceChange(idx, 'priority', v)}
                            >
                              <SelectTrigger
                                className={cn(
                                  'min-h-[44px] h-11 rounded-xl font-bold text-xs shadow-xs',
                                  device.priority === 'URGENT'
                                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-extrabold'
                                    : device.priority === 'HIGH'
                                    ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 font-bold'
                                    : device.priority === 'MEDIUM'
                                    ? 'bg-yellow-50 dark:bg-yellow-950/60 border-yellow-300 dark:border-yellow-800 text-yellow-800 dark:text-yellow-300 font-bold'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                )}
                              >
                                <SelectValue placeholder="Priority" />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl shadow-xl">
                                <SelectItem value="NORMAL" className="text-xs font-semibold">
                                  Normal Priority
                                </SelectItem>
                                <SelectItem
                                  value="MEDIUM"
                                  className="text-xs font-bold text-yellow-700 dark:text-yellow-400"
                                >
                                  Medium Priority
                                </SelectItem>
                                <SelectItem
                                  value="HIGH"
                                  className="text-xs font-bold text-amber-700 dark:text-amber-400"
                                >
                                  High Priority
                                </SelectItem>
                                <SelectItem
                                  value="URGENT"
                                  className="text-xs font-bold text-rose-700 dark:text-rose-400"
                                >
                                  Urgent / Expedited
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Assign Technician
                            </Label>
                            <Select
                              value={device.technicianId || 'unassigned'}
                              onValueChange={(v) =>
                                handleDeviceChange(idx, 'technicianId', v === 'unassigned' ? '' : v)
                              }
                            >
                              <SelectTrigger className="min-h-[44px] h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-emerald-500/20">
                                <SelectValue placeholder="Auto-assign / Unassigned" />
                              </SelectTrigger>
                              <SelectContent className="rounded-xl shadow-xl">
                                <SelectItem
                                  value="unassigned"
                                  className="text-xs font-medium text-slate-500 dark:text-slate-400"
                                >
                                  Auto-assign / Unassigned
                                </SelectItem>
                                {technicians.map((t) => (
                                  <SelectItem key={t.id} value={t.id} className="text-xs font-medium">
                                    <div className="flex items-center gap-2">
                                      <span>{t.name}</span>
                                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                                        ({(t.role || 'TECHNICIAN').replace(/_/g, ' ')})
                                      </span>
                                    </div>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                              Est. Ready Date
                            </Label>
                            <div className="relative">
                              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 dark:text-slate-500" />
                              <Input
                                type="date"
                                value={device.expectedCompletionDate}
                                onChange={(e) =>
                                  handleDeviceChange(
                                    idx,
                                    'expectedCompletionDate',
                                    e.target.value
                                  )
                                }
                                className="min-h-[44px] h-11 pl-9 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="p-4 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={cn(
                                  'w-9 h-9 rounded-xl flex items-center justify-center transition-colors shadow-xs shrink-0',
                                  device.hasBatteryWarranty
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                )}
                              >
                                <BatteryCharging className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                                  <span>Battery Replacement Warranty</span>
                                  {device.hasBatteryWarranty && (
                                    <Badge
                                      variant="outline"
                                      className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 text-[10px] font-extrabold px-2 py-0.5"
                                    >
                                      {String(device.batteryWarrantyPeriod || '').includes('2') ||
                                      String(device.batteryWarrantyPeriod || '')
                                        .toUpperCase()
                                        .includes('2_YEAR')
                                        ? '2 Years Warranty'
                                        : device.batteryWarrantyPeriod === '1_YEAR'
                                        ? '1 Year Warranty'
                                        : '6 Months Warranty'}
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Does this repair service include a warranted battery replacement?
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center p-1 bg-slate-200/80 dark:bg-slate-800 rounded-xl text-xs font-bold shrink-0 self-start sm:self-auto shadow-inner border border-slate-300/50 dark:border-slate-700">
                              <button
                                type="button"
                                onClick={() => handleDeviceChange(idx, 'hasBatteryWarranty', false)}
                                className={cn(
                                  'min-h-[40px] md:min-h-[34px] px-3.5 py-1.5 rounded-lg transition-all cursor-pointer',
                                  !device.hasBatteryWarranty
                                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                )}
                              >
                                No Warranty
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeviceChange(idx, 'hasBatteryWarranty', true)}
                                className={cn(
                                  'min-h-[40px] md:min-h-[34px] px-3.5 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5',
                                  device.hasBatteryWarranty
                                    ? 'bg-emerald-600 text-white shadow-sm'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                )}
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                <span>Warranty</span>
                              </button>
                            </div>
                          </div>

                          {device.hasBatteryWarranty && (
                            <div className="pt-3 border-t border-slate-200/90 dark:border-slate-700 grid grid-cols-1 md:grid-cols-3 gap-3.5 animate-in fade-in duration-200">
                              <div className="space-y-1.5">
                                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                  Warranty Duration
                                </Label>
                                <Select
                                  value={device.batteryWarrantyPeriod || '6_MONTHS'}
                                  onValueChange={(v) =>
                                    handleDeviceChange(idx, 'batteryWarrantyPeriod', v)
                                  }
                                >
                                  <SelectTrigger className="min-h-[44px] h-11 rounded-xl border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold shadow-xs">
                                    <SelectValue placeholder="Select Warranty Period" />
                                  </SelectTrigger>
                                  <SelectContent className="rounded-xl">
                                    <SelectItem value="6_MONTHS" className="text-xs font-semibold">
                                      6 Months Warranty
                                    </SelectItem>
                                    <SelectItem value="1_YEAR" className="text-xs font-semibold">
                                      1 Year (12 Months) Warranty
                                    </SelectItem>
                                    <SelectItem value="2_YEARS" className="text-xs font-semibold">
                                      2 Years (24 Months) Extended Warranty
                                    </SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>

                              <div className="space-y-1.5">
                                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                  Battery Specification
                                </Label>
                                <Input
                                  placeholder="e.g. Original Replacement Battery"
                                  value={device.batteryType || ''}
                                  onChange={(e) =>
                                    handleDeviceChange(idx, 'batteryType', e.target.value)
                                  }
                                  className="min-h-[44px] h-11 rounded-xl border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium shadow-xs"
                                />
                              </div>

                              <div className="space-y-1.5">
                                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                  Calculated Expiry Date
                                </Label>
                                <div className="min-h-[44px] h-11 px-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-bold text-xs flex items-center justify-between shadow-xs">
                                  <span className="truncate">
                                    {calculateWarrantyExpiryPreview(
                                      device.batteryWarrantyPeriod || '6_MONTHS'
                                    )}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className="bg-emerald-100/80 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 text-[9px] font-bold shrink-0 ml-1.5"
                                  >
                                    Auto Date
                                  </Badge>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </motion.div>
                );
              })}

              <Button
                type="button"
                variant="outline"
                onClick={addAnotherDevice}
                className="w-full min-h-[52px] h-14 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/80 font-bold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Plus className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                <span>Add Another Device to This Customer Visit</span>
              </Button>
            </div>
          </div>

          <div className="xl:col-span-4 space-y-6 xl:sticky xl:top-24">
            <Card className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 shadow-lg bg-white dark:bg-slate-900 overflow-hidden">
              <CardHeader className="bg-slate-900 dark:bg-slate-950 text-white p-5 sm:p-6 border-b border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <CardTitle className="text-base font-bold text-white flex items-center gap-2">
                      <Banknote className="w-5 h-5 text-emerald-400 shrink-0" />
                      <span>Intake Summary</span>
                    </CardTitle>
                    <CardDescription className="text-slate-400 text-xs">
                      {receivingMethod === 'COURIER'
                        ? 'Courier Delivery Intake'
                        : 'Walk-in Customer Visit'}
                    </CardDescription>
                  </div>
                  <Badge className="bg-blue-600 text-white text-xs px-2.5 py-1 shrink-0">
                    {devices.length} {devices.length === 1 ? 'Device' : 'Devices'}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-5 sm:p-6 space-y-5">
                <div className="mts-surface-secondary bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 space-y-1 text-xs">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                    <span className="truncate">{customer.name || 'Customer Name'}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                      {customer.customerId || 'New Customer'}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono">
                    {customer.phone || 'Phone Number'}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 text-[11px] flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                    <span className="truncate">
                      {customer.address || customer.district || 'Location'}
                    </span>
                  </div>
                  {receivingMethod === 'COURIER' && (
                    <div className="pt-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <Package className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="truncate">
                        Via {courierIn.courierCompany || 'Courier'} (Trk:{' '}
                        {courierIn.courierTrackingNumber || 'Pending'})
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Device List
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {devices.map((d, i) => (
                      <div
                        key={d.id}
                        className="text-xs flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate min-w-0">
                          {i + 1}. {formatIntakeDeviceLabel(d.deviceBrand, d.deviceModel)}
                        </span>
                        <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                          {formatNPR(Math.max(0, Number(d.estimatedCost) || 0))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <Separator className="bg-slate-100 dark:bg-slate-800" />

                <div className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                    <span>Total Estimated Cost:</span>
                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {formatNPR(totalEstimatedCost)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Total Advance Deposit:</span>
                    <span className="font-mono tabular-nums font-bold">
                      {formatNPR(totalAdvancePaid)}
                    </span>
                  </div>

                  <Separator className="bg-slate-100 dark:bg-slate-800" />

                  <div className="flex items-center justify-between text-base font-extrabold text-slate-900 dark:text-white">
                    <span>Est. Balance Due:</span>
                    <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">
                      {formatNPR(totalRemaining)}
                    </span>
                  </div>
                </div>

                <div className="pt-2 space-y-2.5">
                  <Button
                    id="submit-repair-intake-btn"
                    type="submit"
                    disabled={loading}
                    className="mts-btn-primary w-full min-h-[48px] h-12 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Registering Intake...</span>
                      </>
                    ) : (
                      <>
                        <span>
                          Register {devices.length} {devices.length === 1 ? 'Device' : 'Devices'}
                        </span>
                        <Plus className="w-4 h-4" />
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/dashboard/repairs')}
                    className="mts-btn-secondary w-full min-h-[44px] h-11 rounded-xl text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                  >
                    Cancel & Return
                  </Button>
                </div>
              </CardContent>
            </Card>

            <div className="bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200/60 dark:border-blue-900/60 rounded-xl p-4 flex items-start gap-3 text-xs text-blue-900 dark:text-blue-200">
              <AlertCircle className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                All registered devices receive a unique{' '}
                <strong>Repair Number (e.g. MTS-2026-0001)</strong> while being linked directly to this customer&apos;s profile.
              </p>
            </div>
          </div>
        </div>
      </form>

      <ServiceSlipModal
        open={isSlipModalOpen}
        onOpenChange={setIsSlipModalOpen}
        repairs={savedSlipRepairs}
        customer={savedSlipCustomer}
        onDone={() => navigate('/dashboard/repairs')}
        onNewIntake={() => {
          clearSelectedCustomer();
          setDevices([createInitialDevice()]);
          setFieldErrors({});
          regenerateClientRequestId();
        }}
      />
    </div>
  );
}