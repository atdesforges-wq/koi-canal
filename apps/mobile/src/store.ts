import AsyncStorage from "@react-native-async-storage/async-storage";

export const store = {
  get: (key: string) => AsyncStorage.getItem(`koi-canal.${key}`).catch(() => null),
  set: (key: string, value: string) => void AsyncStorage.setItem(`koi-canal.${key}`, value).catch(() => {}),
};
