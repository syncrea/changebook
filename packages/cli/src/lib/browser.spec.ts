import { isWsl, openerOf } from './browser.js';

const URL_WITH_AMP = 'http://127.0.0.1:4380/login?code=cbl_x&next=%2Fc%2Fa';

describe('openerOf', () => {
  it('opens with the system’s own opener on macOS, Windows and Linux', () => {
    expect(openerOf('darwin', URL_WITH_AMP)).toEqual(['open', [URL_WITH_AMP]]);
    expect(openerOf('win32', URL_WITH_AMP)).toEqual([
      'rundll32',
      ['url.dll,FileProtocolHandler', URL_WITH_AMP],
    ]);
    expect(openerOf('linux', URL_WITH_AMP)).toEqual([
      'xdg-open',
      [URL_WITH_AMP],
    ]);
  });

  it('opens with wslview under WSL when there is one', () => {
    expect(openerOf('linux', URL_WITH_AMP, { wslview: true })).toEqual([
      'wslview',
      [URL_WITH_AMP],
    ]);
  });

  it('opens with Windows’ url.dll through interop under WSL without wslview (not cmd: & in URLs)', () => {
    expect(openerOf('linux', URL_WITH_AMP, { wslview: false })).toEqual([
      'rundll32.exe',
      ['url.dll,FileProtocolHandler', URL_WITH_AMP],
    ]);
  });
});

describe('isWsl', () => {
  it('knows WSL by WSL_DISTRO_NAME or by Microsoft in the kernel’s version, in any case', () => {
    expect(isWsl({ WSL_DISTRO_NAME: 'Ubuntu' }, undefined)).toBe(true);
    expect(
      isWsl({}, 'Linux version 6.6.87.2-microsoft-standard-WSL2 (gcc)'),
    ).toBe(true);
    expect(isWsl({}, 'Linux version 4.4.0-19041-Microsoft')).toBe(true);
    expect(
      isWsl({ WSL_DISTRO_NAME: '' }, 'Linux version 7.0.0-43-generic'),
    ).toBe(false);
    expect(isWsl({}, undefined)).toBe(false);
  });
});
