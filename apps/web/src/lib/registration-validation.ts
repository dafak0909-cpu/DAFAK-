export function validateBusinessName(value: string): string | null {
  const name = value.trim();
  if (name.length < 2) return "اسم النشاط يجب أن يتكون من حرفين على الأقل.";
  if (name.length > 120) return "اسم النشاط طويل جداً؛ الحد الأقصى 120 حرفاً.";
  return null;
}

export function validateAccountRegistration(input: {
  fullName: string;
  businessName: string;
  email: string;
  phone: string;
  password: string;
}): string | null {
  const fullName = input.fullName.trim();
  const email = input.email.trim();
  const phone = input.phone.trim();

  if (fullName.length < 2 || fullName.length > 100) {
    return "أدخل اسماً كاملاً من حرفين إلى 100 حرف.";
  }
  const businessNameError = validateBusinessName(input.businessName);
  if (businessNameError) return businessNameError;
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "أدخل بريداً إلكترونياً صحيحاً.";
  }
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (!/^[+\d\s().-]+$/.test(phone) || digits.length < 6 || digits.length > 20) {
      return "رقم الهاتف غير صحيح؛ استخدم رمز الدولة عند الحاجة.";
    }
  }
  if (input.password.length < 8 || input.password.length > 128) {
    return "يجب أن تكون كلمة المرور بين 8 و128 حرفاً.";
  }
  return null;
}

export function validateLoginCredentials(emailValue: string, password: string): string | null {
  const email = emailValue.trim();
  if (email.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
    return "أدخل بريداً إلكترونياً صحيحاً.";
  }
  if (password.length === 0 || password.length > 128) {
    return "أدخل كلمة المرور (بحد أقصى 128 حرفاً).";
  }
  return null;
}
