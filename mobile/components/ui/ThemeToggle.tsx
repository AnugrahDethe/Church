import { Feather } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';
import { useThemeStore } from '../../store/theme.store';
import { useLanguageStore } from '../../store/language.store';

export default function ThemeToggle() {
  const { dark, toggle } = useThemeStore();
  const hi = useLanguageStore(state => state.language === 'hi');
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={dark ? (hi ? 'लाइट मोड' : 'Switch to light mode') : (hi ? 'डार्क मोड' : 'Switch to dark mode')}
      onPress={toggle}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Feather name={dark ? 'sun' : 'moon'} size={22} color={dark ? '#fcd34d' : '#293353'} />
    </TouchableOpacity>
  );
}
