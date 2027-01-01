import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  profile: vi.fn(),
  diagnostics: vi.fn(),
  updateProfile: vi.fn(),
  setLocale: vi.fn(),
}));

vi.mock("../utils/trpc.js", () => ({
  trpc: {
    auth: { me: { query: mocks.me } },
    account: {
      profile: { query: mocks.profile },
      updateProfile: { mutate: mocks.updateProfile },
      changeEmail: { mutate: vi.fn() },
      changePassword: { mutate: vi.fn() },
      requestPasswordVerification: { mutate: vi.fn() },
      exportData: { query: vi.fn() },
      deleteAccount: { mutate: vi.fn() },
    },
    system: { diagnostics: { query: mocks.diagnostics } },
  },
}));

vi.mock("../lib/auth.js", () => ({
  ensureFreshSession: vi.fn().mockResolvedValue(undefined),
  logout: vi.fn(),
  signOutAllDevices: vi.fn(),
  signOutOtherDevices: vi.fn(),
}));

// The provider is deliberately replaced by a spy: these tests assert when the
// account page is allowed to *ask* for a language change, not how the provider
// stores it.
vi.mock("../i18n/LocaleContext.js", () => ({
  useLocale: () => ({
    locale: "en",
    dir: "ltr",
    setLocale: mocks.setLocale,
    t: (key: string) => key,
  }),
}));

import { Account } from "../pages/Account.js";
import { LOCALES } from "../i18n/locales.js";

type Profile = {
  name: string;
  preferences: {
    language: string;
    communications: { product: boolean; billing: boolean; marketing: boolean };
    accessibility: { reducedMotion: boolean; highContrast: boolean };
  };
};

function profileFixture(language: string): Profile {
  return {
    name: "Rimu Panel Works",
    preferences: {
      language,
      communications: { product: true, billing: true, marketing: false },
      accessibility: { reducedMotion: false, highContrast: false },
    },
  };
}

function renderAccount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Account />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { client, ...view };
}

async function languageSelect() {
  const select = (await screen.findByLabelText(
    "Language",
  )) as HTMLSelectElement;
  return select;
}

beforeEach(() => {
  mocks.me.mockResolvedValue({ email: "owner@example.com" });
  mocks.diagnostics.mockResolvedValue(null);
  mocks.updateProfile.mockResolvedValue(undefined);
  mocks.profile.mockResolvedValue(profileFixture("en"));
});

afterEach(() => {
  cleanup();
  mocks.me.mockReset();
  mocks.profile.mockReset();
  mocks.diagnostics.mockReset();
  mocks.updateProfile.mockReset();
  mocks.setLocale.mockReset();
});

describe("Account language preference", () => {
  it("offers exactly the registered locales and shows the saved preference", async () => {
    mocks.profile.mockResolvedValue(profileFixture("mi"));
    renderAccount();

    const select = await languageSelect();
    await waitFor(() => expect(select.value).toBe("mi"));

    const options = within(select).getAllByRole("option");
    expect(options.map((option) => option.getAttribute("value"))).toEqual(
      LOCALES.map((locale) => locale.code),
    );
    expect(options).toHaveLength(LOCALES.length);
    // The control is a real option list, not a free-text field that accepts
    // codes the language system does not ship.
    expect(screen.queryByPlaceholderText("en or mi-NZ")).toBeNull();
  });

  it("maps an unregistered stored preference onto a registered option", async () => {
    mocks.profile.mockResolvedValue(profileFixture("mi-NZ"));
    renderAccount();
    const select = await languageSelect();
    await waitFor(() => expect(select.value).toBe("mi"));

    cleanup();
    mocks.profile.mockResolvedValue(profileFixture("zz"));
    renderAccount();
    const second = await languageSelect();
    await waitFor(() => expect(second.value).toBe("en"));
  });

  it("never writes or applies a language just because the page mounted", async () => {
    mocks.profile.mockResolvedValue(profileFixture("mi"));
    renderAccount();

    const select = await languageSelect();
    await waitFor(() => expect(select.value).toBe("mi"));

    expect(mocks.updateProfile).not.toHaveBeenCalled();
    expect(mocks.setLocale).not.toHaveBeenCalled();
  });

  it("saves the chosen language through the preferences update and applies it only after the server accepts", async () => {
    let resolveSave!: () => void;
    mocks.updateProfile.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );
    renderAccount();

    const select = await languageSelect();
    await waitFor(() => expect(select.value).toBe("en"));

    fireEvent.change(select, { target: { value: "de" } });
    expect(select.value).toBe("de");

    await act(async () => {
      fireEvent.submit(select.closest("form")!);
    });

    expect(mocks.updateProfile).toHaveBeenCalledTimes(1);
    const payload = mocks.updateProfile.mock.calls[0][0];
    expect(payload.preferences.language).toBe("de");
    // The interface language must not move while the server has not answered.
    expect(mocks.setLocale).not.toHaveBeenCalled();

    await act(async () => {
      resolveSave();
    });

    await waitFor(() => expect(mocks.setLocale).toHaveBeenCalledWith("de"));
    expect(mocks.setLocale).toHaveBeenCalledTimes(1);
  });

  it("keeps the selection and leaves the interface language alone when the save fails", async () => {
    mocks.updateProfile.mockRejectedValue(new Error("Server unavailable"));
    renderAccount();

    const select = await languageSelect();
    await waitFor(() => expect(select.value).toBe("en"));

    fireEvent.change(select, { target: { value: "de" } });
    await act(async () => {
      fireEvent.submit(select.closest("form")!);
    });

    await screen.findByText("Server unavailable");
    expect(mocks.setLocale).not.toHaveBeenCalled();
    expect(select.value).toBe("de");
  });

  it("does not re-apply the language when the save left it unchanged", async () => {
    mocks.profile.mockResolvedValue(profileFixture("mi"));
    renderAccount();

    const select = await languageSelect();
    await waitFor(() => expect(select.value).toBe("mi"));

    await act(async () => {
      fireEvent.submit(select.closest("form")!);
    });

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledTimes(1));
    expect(mocks.updateProfile.mock.calls[0][0].preferences.language).toBe("mi");
    expect(mocks.setLocale).not.toHaveBeenCalled();
  });

  it("does not let a stale profile response overwrite a newer language switch", async () => {
    const { client } = renderAccount();

    const select = await languageSelect();
    await waitFor(() => expect(select.value).toBe("en"));

    fireEvent.change(select, { target: { value: "de" } });
    expect(select.value).toBe("de");

    // A refetch still carrying the old preference arrives after the switch.
    mocks.profile.mockResolvedValue(profileFixture("en"));
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["account", "profile"] });
    });

    expect(select.value).toBe("de");
    expect(mocks.setLocale).not.toHaveBeenCalled();
  });
});
