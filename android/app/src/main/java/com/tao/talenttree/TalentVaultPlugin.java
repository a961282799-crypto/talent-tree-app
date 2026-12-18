package com.tao.talenttree;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Only the non-exportable wrapping key lives in Android Keystore. */
@CapacitorPlugin(name = "TalentVault")
public class TalentVaultPlugin extends Plugin {
    private static final String ALIAS = "com.tao.talenttree.ai.v1";
    private static final String STORE = "AndroidKeyStore";
    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("talent_vault", Context.MODE_PRIVATE);
    }

    private KeyStore store() throws Exception {
        KeyStore ks = KeyStore.getInstance(STORE);
        ks.load(null);
        return ks;
    }

    private SecretKey key(boolean create) throws Exception {
        KeyStore ks = store();
        if (ks.containsAlias(ALIAS)) return (SecretKey) ks.getKey(ALIAS, null);
        if (!create) throw new IllegalStateException();
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return gen.generateKey();
    }

    @PluginMethod
    public synchronized void read(PluginCall call) {
        try {
            String data = prefs().getString("blob", null);
            JSObject result = new JSObject();
            if (data != null) {
                byte[] bytes = Base64.decode(data, Base64.NO_WRAP);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, bytes, 0, 12));
                result.put("value", new String(cipher.doFinal(bytes, 12, bytes.length - 12), StandardCharsets.UTF_8));
            }
            call.resolve(result);
        } catch (Exception e) { call.reject("vault_read"); }
    }

    @PluginMethod
    public synchronized void write(PluginCall call) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(true));
            byte[] iv = cipher.getIV();
            if (iv.length != 12) throw new IllegalStateException();
            byte[] encrypted = cipher.doFinal(call.getString("value").getBytes(StandardCharsets.UTF_8));
            byte[] bytes = Arrays.copyOf(iv, iv.length + encrypted.length);
            System.arraycopy(encrypted, 0, bytes, iv.length, encrypted.length);
            if (!prefs().edit().putString("blob", Base64.encodeToString(bytes, Base64.NO_WRAP)).commit())
                throw new IllegalStateException();
            call.resolve();
        } catch (Exception e) { call.reject("vault_write"); }
    }

    @PluginMethod
    public synchronized void erase(PluginCall call) {
        try {
            KeyStore ks = store();
            if (ks.containsAlias(ALIAS)) ks.deleteEntry(ALIAS);
            if (!prefs().edit().clear().commit()) throw new IllegalStateException();
            call.resolve();
        } catch (Exception e) { call.reject("vault_erase"); }
    }
}
