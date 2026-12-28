const digitsOf = (value) => String(value || '').replace(/\D/g, '');

const checkDigit = (digits) => {
  const sum = digits
    .split('')
    .reduce((total, digit, index) => total + Number(digit) * (digits.length + 1 - index), 0);
  const rest = (sum * 10) % 11;
  return rest === 10 ? 0 : rest;
};

export const isValidCpf = (value) => {
  const digits = digitsOf(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  return (
    checkDigit(digits.slice(0, 9)) === Number(digits[9])
    && checkDigit(digits.slice(0, 10)) === Number(digits[10])
  );
};

export const formatCpf = (value) =>
  digitsOf(value)
    .slice(0, 11)
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
