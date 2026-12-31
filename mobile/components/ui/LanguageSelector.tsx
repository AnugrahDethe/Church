import { useTheme } from '../../store/theme.store';
import React from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  View,
} from 'react-native';
import { useLanguageStore } from '../../store/language.store';

const ACCENT = '#7B5CF6';
const ACCENT_LIGHT = '#9B7BF7';
const CARD = '#161936';
const BORDER = '#1E2342';
const TEXT = '#F3F4F6';

export default function LanguageSelector() {
  const { styles } = useTheme(baseStyles);
  const { language, toggleLanguage } = useLanguageStore();

  return (
    <TouchableOpacity
      style={styles.container}
      onPress={toggleLanguage}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`Switch to ${language === 'en' ? 'Hindi' : 'English'}`}
    >
      <View style={styles.badge}>
        <Text style={styles.badgeText}>
          {language === 'en' ? 'आ' : 'En'}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const baseStyles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#3A2A6A',
    borderWidth: 1.5,
    borderColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
    includeFontPadding: false,
    textAlign: 'center',
  },
});
