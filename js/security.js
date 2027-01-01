(() => {
  'use strict';

  const scopeList = Object.freeze([
    'openid',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/userinfo.profile',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.readonly'
  ]);
  const scopes = scopeList.join(' ');
  const allowedScopes = new Set([...scopeList, 'email', 'profile']);

  function validateTokenScopes(response) {
    // Don't reuse old incremental grants (full Drive/Sheets) even if Google
    // unexpectedly returns them. Do not put the token into app state first.
    const granted = String(response.scope || '').split(/\s+/).filter(Boolean);
    if (!granted.length || granted.some(scope => !allowedScopes.has(scope))) {
      throw Error('Google returned unexpected permissions. Revoke the old Ours connection in your Google Account and try again.');
    }
    const normalized = new Set(granted.map(scope => ({
      email: scopeList[1], profile: scopeList[2]
    })[scope] || scope));
    if (scopeList.some(scope => !normalized.has(scope))) {
      throw Error('Please grant all requested identity, file-specific write and Drive read-only permissions.');
    }
  }

  function trustedURL(value) {
    const url = new URL(value);
    if (url.username || url.password || url.hash) throw Error('Unexpected API URL.');
    return url;
  }

  function apiURL(value, method, config) {
    const u = trustedURL(value);
    const p = decodeURIComponent(u.pathname);
    const verb = method || 'GET';
    const tab = "'" + config.sheetTab.replace(/'/g, "''") + "'!";
    const sheetPath = '/v4/spreadsheets/' + config.spreadsheetId + '/values/' + tab;
    let allowed = false;
    if (u.origin === 'https://openidconnect.googleapis.com') {
      allowed = verb === 'GET' && p === '/v1/userinfo';
    } else if (u.origin === 'https://sheets.googleapis.com' && p.startsWith(sheetPath)) {
      const range = p.slice(sheetPath.length);
      allowed = (verb === 'GET' && ['A1:W1', 'A2:W'].includes(range))
        || (verb === 'PUT' && /^(A|V|W)1:W1$/.test(range) && u.searchParams.get('valueInputOption') === 'RAW')
        || (verb === 'POST' && range === 'A:W:append' && u.searchParams.get('valueInputOption') === 'RAW');
    } else if (u.origin === 'https://www.googleapis.com') {
      allowed = (verb === 'GET' && /^\/drive\/v3\/files\/[A-Za-z0-9_-]+$/.test(p))
        || (verb === 'POST' && p === '/upload/drive/v3/files' && u.searchParams.get('uploadType') === 'resumable');
    }
    if (!allowed) throw Error('Blocked unexpected API endpoint or method.');
    return u;
  }

  function uploadURL(value) {
    const u = trustedURL(value);
    if (u.origin !== 'https://www.googleapis.com'
        || u.pathname !== '/upload/drive/v3/files'
        || !u.searchParams.get('upload_id')) throw Error('Unexpected upload session URL.');
    return u;
  }

  let pickerLibrary;
  function loadPicker() {
    if (window.google?.picker?.PickerBuilder) return Promise.resolve();
    if (!pickerLibrary) {
      pickerLibrary = new Promise((resolve, reject) => {
        const loadModule = () => window.gapi.load('picker', {
          callback: resolve,
          onerror: () => reject(Error('Google Picker could not load.')),
          timeout: 15000,
          ontimeout: () => reject(Error('Google Picker timed out.'))
        });
        if (window.gapi?.load) {
          loadModule();
        } else {
          const script = document.createElement('script');
          script.src = 'https://apis.google.com/js/api.js';
          script.async = true;
          script.onload = loadModule;
          script.onerror = () => reject(Error('Google Picker script could not load.'));
          document.head.append(script);
        }
      }).catch(error => {
        pickerLibrary = null;
        throw error;
      });
    }
    return pickerLibrary;
  }

  let activePicker = null;
  let cancelPicker = null;
  function closePicker() {
    const cancel = cancelPicker;
    cancelPicker = null;
    if (cancel) cancel();
  }

  async function selectArchiveFile(config, token, kind, stillActive) {
    if (!config.pickerKey || !/^\d+$/.test(String(config.pickerAppId || ''))) {
      throw Error('Google Picker is not configured. Add the website-restricted Picker key and OAuth project number in config.js.');
    }
    await loadPicker();
    if (!stillActive()) throw Error('Your Google session ended. Sign in again.');
    const p = window.google.picker;
    const expected = kind === 'folder' ? config.folderId : config.spreadsheetId;
    const view = new p.DocsView(kind === 'folder' ? p.ViewId.FOLDERS : p.ViewId.SPREADSHEETS)
      .setMode(p.DocsViewMode.LIST)
      .setFileIds(expected);
    if (kind === 'folder') view.setIncludeFolders(true).setSelectFolderEnabled(true);
    return new Promise((resolve, reject) => {
      let finished = false;
      const finish = (error, selected) => {
        if (finished) return;
        finished = true;
        cancelPicker = null;
        const picker = activePicker;
        activePicker = null;
        if (picker) {
          try { picker.setVisible(false); } catch {}
          try { picker.dispose(); } catch {}
        }
        if (error) reject(error);
        else resolve(selected);
      };
      cancelPicker = () => finish(null, false);
      try {
        activePicker = new p.PickerBuilder()
          .addView(view)
          .setOAuthToken(token)
          .setDeveloperKey(config.pickerKey)
          .setAppId(String(config.pickerAppId))
          .setOrigin(window.location.origin)
          .setTitle(kind === 'folder' ? 'Authorize your archive folder' : 'Authorize your archive spreadsheet')
          .enableFeature(p.Feature.NAV_HIDDEN)
          .setCallback(data => {
            if (!stillActive()) { finish(null, false); return; }
            if (data.action === p.Action.CANCEL) { finish(null, false); return; }
            if (data.action === p.Action.PICKED) {
              const docs = data.docs || [];
              if (docs.length !== 1 || docs[0].id !== expected) {
                finish(Error('Select only the configured archive ' + (kind === 'folder' ? 'folder.' : 'spreadsheet.')));
              } else {
                finish(null, true);
              }
            } else if (data.action === p.Action.ERROR) {
              finish(Error('Google Picker could not authorize this file. Check the key and project number.'));
            }
          })
          .build();
        activePicker.setVisible(true);
      } catch (error) {
        finish(error);
      }
    });
  }

  window.OURS_SECURITY = Object.freeze({
    scopes, validateTokenScopes, apiURL, uploadURL, selectArchiveFile, closePicker
  });
})();
