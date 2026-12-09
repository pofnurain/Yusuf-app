(function () {
  "use strict";

  const STORAGE_KEY = "svault_demo_state_v1";

  const CONFIG = {
    sCoinPrice: 1.20,
    eCoinPrice: 2.00,
    regularRenewalCost: 10,
    regularMonths: 6,
    eliteRenewalCost: 20,
    eliteMonths: 6,
    eliteDiscount: 0.05,
    referralSignupSCoins: 5,
    smartContractFeeSCoins: 1,
    welcomeSCoins: 25,
    welcomeECoins: 5
  };

  const COIN_NAME = { S: "S-Coins", E: "E-Coins" };

  function defaultState() {
    return {
      user: null,
      session: false,
      balances: { s: 0, e: 0 },
      transactions: [],
      membership: { regularExpiry: null, elite: false, eliteExpiry: null },
      settings: { eliteUpgradeFeeECoins: null },
      processed: []
    };
  }

  let state = defaultState();
  let currentView = "wallet";

  const welcomeEl = document.getElementById("screen-welcome");
  const appEl = document.getElementById("screen-app");
  const mainEl = document.getElementById("main");
  const modalRoot = document.getElementById("modal-root");
  const toastEl = document.getElementById("toast");

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) state = Object.assign(defaultState(), JSON.parse(raw));
    } catch (err) {
      state = defaultState();
    }
    if (!state.settings) state.settings = { eliteUpgradeFeeECoins: null };
    if (!Array.isArray(state.processed)) state.processed = [];
    if (!Array.isArray(state.transactions)) state.transactions = [];
    if (!state.membership) state.membership = { regularExpiry: null, elite: false, eliteExpiry: null };
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {}
  }

  function uid() {
    try {
      if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    } catch (err) {}
    return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function now() { return new Date().toISOString(); }

  function fmt(n) {
    return Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function addMonths(date, months) {
    const d = new Date(date);
    d.setMonth(d.getMonth() + months);
    return d;
  }

  function dateShort(iso) {
    if (!iso) return "-";
    return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  }

  function dateTime(iso) {
    if (!iso) return "-";
    return new Date(iso).toLocaleString("en-US", {
      month: "short", day: "numeric", hour: "2-digit", minute: "2-digit"
    });
  }

  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }

  function fail(message) { return { ok: false, message: message }; }
  function ok(message) { return { ok: true, message: message }; }

  function applyDelta(coin, delta) {
    if (coin === "S") state.balances.s += delta;
    else state.balances.e += delta;
  }

  function makeTx(type, coin, amount, status, description) {
    return { id: uid(), type: type, coin: coin, amount: amount, status: status, description: description, createdAt: now() };
  }

  function membershipActive(expiry) {
    return !!expiry && new Date(expiry) > new Date();
  }

  function isEliteActive() {
    return state.membership.elite && membershipActive(state.membership.eliteExpiry);
  }

  function perform(requestId, run) {
    if (requestId && state.processed.indexOf(requestId) !== -1) {
      return fail("This request was already processed.");
    }
    if (requestId) state.processed.push(requestId);
    const res = run();
    if (res && res.ok) {
      save();
      render();
      toast(res.message, "success");
    } else {
      if (requestId) state.processed = state.processed.filter(function (x) { return x !== requestId; });
      toast((res && res.message) || "Action failed.", "error");
    }
    return res;
  }

  function toast(message, kind) {
    toastEl.textContent = message;
    toastEl.className = "toast show " + (kind || "");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.className = "toast"; }, 2800);
  }

  function openModal(html) {
    modalRoot.innerHTML = '<div class="overlay"><div class="modal">' + html + "</div></div>";
  }

  function closeModal() {
    modalRoot.innerHTML = "";
  }

  function register(fields) {
    if (state.user) return fail("An account already exists on this device. Log in, or reset demo data in Settings.");
    const username = (fields.username || "").trim();
    const email = (fields.email || "").trim();
    const password = fields.password || "";
    if (username.length < 3) return fail("Username must be at least 3 characters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email address.");
    if (password.length < 6) return fail("Password must be at least 6 characters.");
    if (!fields.accept) return fail("You must accept the Terms to continue.");

    state.user = { username: username, email: email, createdAt: now() };
    state.session = true;
    state.balances = { s: CONFIG.welcomeSCoins, e: CONFIG.welcomeECoins };
    state.membership = { regularExpiry: null, elite: false, eliteExpiry: null };
    state.transactions = [
      makeTx("DEMO_COIN_CREDIT", "S", CONFIG.welcomeSCoins, "completed", "Welcome demo grant - " + CONFIG.welcomeSCoins + " S-Coins"),
      makeTx("DEMO_COIN_CREDIT", "E", CONFIG.welcomeECoins, "completed", "Welcome demo grant - " + CONFIG.welcomeECoins + " E-Coins")
    ];
    save();
    return ok("Account created. Welcome to S.Vault (demo).");
  }

  function login(fields) {
    if (!state.user) return fail("No account on this device yet. Create one first.");
    const username = (fields.username || "").trim().toLowerCase();
    if (username !== state.user.username.toLowerCase()) return fail("That username does not match the account on this device.");
    if (!(fields.password || "")) return fail("Enter your password.");
    state.session = true;
    save();
    return ok("Signed in (demo).");
  }

  function buy(coin, amount) {
    amount = Math.floor(amount);
    if (!(amount > 0)) return fail("Enter a positive whole number.");
    applyDelta(coin, amount);
    state.transactions.unshift(makeTx("DEMO_COIN_CREDIT", coin, amount, "completed",
      "Demo purchase - " + amount + " " + COIN_NAME[coin] + " credited"));
    return ok("Credited " + amount + " " + COIN_NAME[coin] + " (demo).");
  }

  function transfer(amount, to) {
    amount = Math.floor(amount);
    if (!(amount > 0)) return fail("Enter a positive whole number.");
    if (amount > state.balances.s) return fail("Insufficient S-Coins. You have " + fmt(state.balances.s) + ".");
    applyDelta("S", -amount);
    state.transactions.unshift(makeTx("DEMO_TRANSFER", "S", -amount, "completed",
      "Demo transfer - " + amount + " S-Coins to " + (to || "a friend")));
    return ok("Transferred " + amount + " S-Coins (demo).");
  }

  function withdraw(amount) {
    amount = Number(amount);
    if (!(amount > 0)) return fail("Enter a valid amount.");
    state.transactions.unshift(makeTx("DEMO_WITHDRAWAL_REQUEST", "S", 0, "pending",
      "Demo withdrawal request - " + fmt(amount) + " S-Coins (not sent to any bank)"));
    return ok("Withdrawal request recorded (demo only). No money moves.");
  }

  function marketPay(priceSCoins) {
    priceSCoins = Number(priceSCoins);
    if (!(priceSCoins > 0)) return fail("Enter a valid price.");
    let price = priceSCoins;
    let discount = 0;
    if (isEliteActive()) {
      discount = Math.round(priceSCoins * CONFIG.eliteDiscount * 100) / 100;
      price = Math.round((priceSCoins - discount) * 100) / 100;
    }
    if (price > state.balances.s) return fail("Insufficient S-Coins for this payment. You have " + fmt(state.balances.s) + ".");
    applyDelta("S", -price);
    let desc = "Demo marketplace payment - " + fmt(price) + " S-Coins";
    if (discount > 0) desc += " (Elite 5% discount, saved " + fmt(discount) + " S-Coins)";
    state.transactions.unshift(makeTx("DEMO_MARKETPLACE_PAYMENT", "S", -price, "completed", desc));
    return ok("Demo marketplace payment completed.");
  }

  function renewRegular() {
    const cost = CONFIG.regularRenewalCost;
    if (state.balances.s < cost) return fail("Need " + cost + " S-Coins to renew. You have " + fmt(state.balances.s) + ".");
    applyDelta("S", -cost);
    const base = membershipActive(state.membership.regularExpiry) ? new Date(state.membership.regularExpiry) : new Date();
    state.membership.regularExpiry = addMonths(base, CONFIG.regularMonths).toISOString();
    state.transactions.unshift(makeTx("DEMO_MEMBERSHIP_RENEWAL", "S", -cost, "completed",
      "Regular Creator membership renewed - 6 months"));
    return ok("Regular Creator membership active for 6 months (demo).");
  }

  function upgradeElite() {
    const fee = state.settings.eliteUpgradeFeeECoins;
    if (fee == null) return fail("Elite upgrade fee is pending founder approval. Enable a test fee in Settings to try it.");
    if (state.balances.e < fee) return fail("Need " + fee + " E-Coins for the upgrade. You have " + fmt(state.balances.e) + ".");
    applyDelta("E", -fee);
    state.membership.elite = true;
    state.membership.eliteExpiry = addMonths(new Date(), CONFIG.eliteMonths).toISOString();
    state.transactions.unshift(makeTx("DEMO_ELITE_UPGRADE", "E", -fee, "completed",
      "Elite Creator upgrade - 6 months"));
    return ok("Elite Creator activated (demo). Enjoy the 5% marketplace discount.");
  }

  function renewElite() {
    if (!state.membership.elite) return fail("Upgrade to Elite Creator first.");
    const cost = CONFIG.eliteRenewalCost;
    if (state.balances.e < cost) return fail("Need " + cost + " E-Coins to renew Elite. You have " + fmt(state.balances.e) + ".");
    applyDelta("E", -cost);
    const base = membershipActive(state.membership.eliteExpiry) ? new Date(state.membership.eliteExpiry) : new Date();
    state.membership.eliteExpiry = addMonths(base, CONFIG.eliteMonths).toISOString();
    state.transactions.unshift(makeTx("DEMO_MEMBERSHIP_RENEWAL", "E", -cost, "completed",
      "Elite Creator membership renewed - 6 months"));
    return ok("Elite Creator membership active for 6 months (demo).");
  }

  function resetDemo() {
    state = defaultState();
    save();
    currentView = "wallet";
    return ok("Demo data reset.");
  }

  function saveFee(value) {
    if (value === "" || value == null) {
      state.settings.eliteUpgradeFeeECoins = null;
    } else {
      const n = Number(value);
      if (!(n >= 0)) return fail("Enter a valid fee or leave empty.");
      state.settings.eliteUpgradeFeeECoins = n;
    }
    save();
    render();
    toast("Test fee saved.");
    return ok("saved");
  }

  function labelType(type) {
    const map = {
      DEMO_COIN_CREDIT: "Coin credit",
      DEMO_COIN_DEBIT: "Coin debit",
      DEMO_TRANSFER: "Transfer",
      DEMO_MEMBERSHIP_RENEWAL: "Membership",
      DEMO_MARKETPLACE_PAYMENT: "Marketplace",
      DEMO_REFERRAL_REWARD: "Referral",
      DEMO_REFUND: "Refund",
      DEMO_WITHDRAWAL_REQUEST: "Withdrawal",
      DEMO_ELITE_UPGRADE: "Elite upgrade"
    };
    return map[type] || type;
  }

  function txList(items) {
    if (!items.length) return '<div class="empty">No transactions yet.</div>';
    return items.map(function (t) {
      const amountHtml = t.amount
        ? '<div class="tx-amount ' + (t.amount < 0 ? "neg" : "") + '">' +
          (t.amount < 0 ? "-" : "+") + fmt(Math.abs(t.amount)) + " " + t.coin + "</div>"
        : "";
      const statusHtml = t.status !== "completed"
        ? ' · <span class="status ' + t.status + '">' + t.status + "</span>"
        : "";
      return '<div class="tx"><div class="tx-desc">' +
        '<div class="tx-title">' + esc(t.description) + "</div>" +
        '<div class="tx-meta">' + labelType(t.type) + " · " + dateTime(t.createdAt) + statusHtml + "</div>" +
        "</div>" + amountHtml + "</div>";
    }).join("");
  }

  function membershipLabel() {
    if (isEliteActive()) return "Elite Creator · expires " + dateShort(state.membership.eliteExpiry);
    if (membershipActive(state.membership.regularExpiry)) return "Regular Creator · expires " + dateShort(state.membership.regularExpiry);
    return "No active membership";
  }

  function walletView() {
    const s = state.balances.s;
    const e = state.balances.e;
    return '' +
      '<div class="cards">' +
        '<div class="card">' +
          '<div class="coin-head"><span class="dot s"></span> S-Coins</div>' +
          '<div class="balance">' + fmt(s) + "</div>" +
          '<div class="ref">≈ $' + fmt(s * CONFIG.sCoinPrice) + ' <span class="demo-tag">DEMO ref</span></div>' +
          '<div class="coin-rate">1 S-Coin = $' + fmt(CONFIG.sCoinPrice) + " (reference, not redeemable)</div>" +
        "</div>" +
        '<div class="card">' +
          '<div class="coin-head"><span class="dot e"></span> E-Coins</div>' +
          '<div class="balance">' + fmt(e) + "</div>" +
          '<div class="ref">≈ $' + fmt(e * CONFIG.eCoinPrice) + ' <span class="demo-tag">DEMO ref</span></div>' +
          '<div class="coin-rate">1 E-Coin = $' + fmt(CONFIG.eCoinPrice) + " (reference, not redeemable)</div>" +
        "</div>" +
      "</div>" +
      '<div class="membership-pill">' + membershipLabel() + "</div>" +
      '<div class="section-title">Wallet actions <span class="hint">all simulated</span></div>' +
      '<div class="actions">' +
        '<button class="action" data-action="buy-s"><span>+</span>Buy S-Coins</button>' +
        '<button class="action" data-action="buy-e"><span>+</span>Buy E-Coins</button>' +
        '<button class="action" data-action="transfer"><span>↗</span>Transfer</button>' +
        '<button class="action" data-action="withdraw"><span>↓</span>Withdraw request</button>' +
      "</div>" +
      '<div class="section-title">Recent transactions</div>' +
      '<div class="tx-list">' + txList(state.transactions.slice(0, 5)) + "</div>" +
      '<div class="notice">Security: this is a local demo. Balances, sessions and transactions live only in this browser. Never share real passwords or 2FA codes.</div>';
  }

  function marketView() {
    const elite = isEliteActive();
    return '' +
      '<div class="section-title">Marketplace payment <span class="hint">simulated</span></div>' +
      '<p class="muted">Test paying for an eligible item with S-Coins. The discount is calculated on the "backend" (here, locally).</p>' +
      (elite
        ? '<div class="discount-note">Elite Creator active: a 5% discount is applied automatically at checkout.</div>'
        : '<div class="notice">Elite Creator members get a 5% marketplace discount on eligible items.</div>') +
      '<form class="panel-form" data-form="market" data-req="' + uid() + '">' +
        '<label>Item price (S-Coins)<input name="price" type="number" min="1" step="0.01" placeholder="e.g. 100" required></label>' +
        '<div class="calc" id="market-calc">You pay: 0.00 S-Coins</div>' +
        '<button type="submit" class="btn primary">Pay with S-Coins (demo)</button>' +
      "</form>" +
      '<div class="notice">No real purchase occurs. Seller accounts, catalogs and order tracking are not part of this prototype.</div>';
  }

  function membershipView() {
    const regular = membershipActive(state.membership.regularExpiry);
    const elite = isEliteActive();
    const fee = state.settings.eliteUpgradeFeeECoins;
    return '' +
      '<div class="section-title">Membership</div>' +
      '<div class="card wide">' +
        "<h3>Regular Creator</h3>" +
        '<div class="row"><span>Status</span><b>' + (regular ? "Active" : "Inactive") + "</b></div>" +
        (regular ? '<div class="row"><span>Expires</span><b>' + dateShort(state.membership.regularExpiry) + "</b></div>" : "") +
        '<div class="row"><span>Renewal</span><b>' + CONFIG.regularRenewalCost + " S-Coins / 6 months</b></div>" +
        '<button class="btn primary block" data-action="renew-regular">' + (regular ? "Renew" : "Join") + " (demo)</button>" +
      "</div>" +
      '<div class="card wide">' +
        "<h3>Elite Creator</h3>" +
        '<div class="row"><span>Status</span><b>' + (elite ? "Active" : "Inactive") + "</b></div>" +
        (elite ? '<div class="row"><span>Expires</span><b>' + dateShort(state.membership.eliteExpiry) + "</b></div>" : "") +
        '<div class="row"><span>Upgrade fee</span><b>' + (fee == null ? "Pending approval" : fee + " E-Coins (test)") + "</b></div>" +
        '<div class="row"><span>Renewal</span><b>' + CONFIG.eliteRenewalCost + " E-Coins / 6 months</b></div>" +
        '<div class="row"><span>Benefit</span><b>5% marketplace discount</b></div>' +
        '<div style="display:grid;gap:8px;margin-top:12px">' +
          '<button class="btn primary block" data-action="upgrade-elite">' + (fee == null ? "Upgrade (fee pending)" : "Upgrade (demo)") + "</button>" +
          '<button class="btn ghost block" data-action="renew-elite">Renew Elite (demo)</button>' +
        "</div>" +
      "</div>" +
      '<div class="notice">The founder has not approved the exact Elite upgrade fee, so it stays configurable. All amounts here are demo only.</div>';
  }

  function settingsView() {
    const fee = state.settings.eliteUpgradeFeeECoins;
    return '' +
      '<div class="section-title">Account</div>' +
      '<div class="card wide">' +
        '<div class="row"><span>Username</span><b>' + esc(state.user.username) + "</b></div>" +
        '<div class="row"><span>Email</span><b>' + esc(state.user.email) + "</b></div>" +
        '<div class="row"><span>Created</span><b>' + dateShort(state.user.createdAt) + "</b></div>" +
        '<div class="row"><span>Storage</span><b>This device only (demo)</b></div>' +
      "</div>" +
      '<div class="section-title">Test settings <span class="hint">developer</span></div>' +
      '<div class="card wide">' +
        '<p class="muted" style="margin-bottom:12px">The Elite upgrade fee is unapproved. Set a test value to try the upgrade flow, or leave empty to disable it.</p>' +
        '<form class="inline-form" data-form="fee">' +
          '<label>Elite upgrade fee (E-Coins)<input name="fee" type="number" min="0" step="1" value="' + (fee == null ? "" : fee) + '" placeholder="not set"></label>' +
          '<button type="submit" class="btn primary">Save</button>' +
        "</form>" +
      "</div>" +
      '<div class="section-title">Install app</div>' +
      '<div class="card wide">' +
        '<p class="muted">iPhone: open in Safari, tap Share, then "Add to Home Screen". Chrome (Android/desktop): use the Install button in the top bar.</p>' +
      "</div>" +
      '<div class="section-title">Danger zone</div>' +
      '<div class="card wide">' +
        '<p class="muted" style="margin-bottom:12px">Erase the local demo account, balances and transactions.</p>' +
        '<button class="btn danger" data-action="reset">Reset demo data</button>' +
      "</div>" +
      '<p class="footnote" style="text-align:center">S.Vault demo · v1.0 · No real money. Not a bank or licensed financial institution.</p>';
  }

  function viewFor(name) {
    if (name === "market") return marketView();
    if (name === "membership") return membershipView();
    if (name === "settings") return settingsView();
    return walletView();
  }

  function bindViewListeners() {
    const priceInput = document.querySelector('[data-form="market"] [name="price"]');
    const calc = document.getElementById("market-calc");
    if (priceInput && calc) {
      priceInput.addEventListener("input", function () {
        const p = Number(priceInput.value) || 0;
        const pay = isEliteActive() ? p * (1 - CONFIG.eliteDiscount) : p;
        calc.textContent = "You pay: " + fmt(pay) + " S-Coins" + (isEliteActive() ? " (5% off " + fmt(p) + ")" : "");
      });
    }
  }

  function render() {
    const loggedIn = state.session && state.user;
    if (!loggedIn) {
      welcomeEl.classList.remove("hidden");
      appEl.classList.add("hidden");
      return;
    }
    welcomeEl.classList.add("hidden");
    appEl.classList.remove("hidden");
    document.getElementById("user-name").textContent = state.user.username;
    mainEl.innerHTML = viewFor(currentView);
    document.querySelectorAll("#tabs button").forEach(function (b) {
      b.classList.toggle("active", b.dataset.view === currentView);
    });
    bindViewListeners();
  }

  function openBuy(coin) {
    const price = coin === "S" ? CONFIG.sCoinPrice : CONFIG.eCoinPrice;
    openModal('' +
      "<h2>Buy " + COIN_NAME[coin] + ' <span class="demo-tag">DEMO</span></h2>' +
      '<p class="muted">Simulated purchase. No real payment is taken.</p>' +
      '<form data-form="buy" data-coin="' + coin + '" data-req="' + uid() + '">' +
        '<label>Amount (' + COIN_NAME[coin] + ')<input name="amount" type="number" min="1" step="1" placeholder="e.g. 10" required></label>' +
        '<div class="calc" id="buy-calc">Reference value: $0.00 (demo)</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn ghost" data-close>Cancel</button>' +
          '<button type="submit" class="btn primary">Confirm demo purchase</button>' +
        "</div>" +
      "</form>");
    const input = document.querySelector('[data-form="buy"] [name="amount"]');
    const calc = document.getElementById("buy-calc");
    if (input && calc) {
      input.addEventListener("input", function () {
        const v = Number(input.value) || 0;
        calc.textContent = "Reference value: $" + fmt(v * price) + " (demo)";
      });
    }
  }

  function openTransfer() {
    openModal('' +
      "<h2>Transfer S-Coins</h2>" +
      '<p class="muted">Simulated internal transfer. No real network or account is involved.</p>' +
      '<form data-form="transfer" data-req="' + uid() + '">' +
        '<label>Recipient (optional)<input name="recipient" type="text" placeholder="e.g. friend_username" maxlength="30"></label>' +
        '<label>Amount (S-Coins)<input name="amount" type="number" min="1" step="1" placeholder="e.g. 5" required></label>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn ghost" data-close>Cancel</button>' +
          '<button type="submit" class="btn primary">Send (demo)</button>' +
        "</div>" +
      "</form>");
  }

  function openWithdraw() {
    openModal('' +
      "<h2>Withdrawal request</h2>" +
      '<p class="muted">This only records a request. It is never sent to a bank or real account.</p>' +
      '<form data-form="withdraw" data-req="' + uid() + '">' +
        '<label>Amount (S-Coins)<input name="amount" type="number" min="0.01" step="0.01" placeholder="e.g. 20" required></label>' +
        '<div class="notice">No money moves. This entry appears as "pending" in your history.</div>' +
        '<div class="modal-actions">' +
          '<button type="button" class="btn ghost" data-close>Cancel</button>' +
          '<button type="submit" class="btn primary">Request (demo)</button>' +
        "</div>" +
      "</form>");
  }

  function openAuth(kind) {
    if (kind === "register") {
      openModal('' +
        "<h2>Create account</h2>" +
        '<p class="muted">Demo account. Details stay on this device only.</p>' +
        '<form data-form="register">' +
          '<label>Username<input name="username" type="text" minlength="3" maxlength="20" required autocomplete="username"></label>' +
          '<label>Email<input name="email" type="email" required autocomplete="email"></label>' +
          '<label>Password<input name="password" type="password" minlength="6" required autocomplete="new-password"></label>' +
          '<label style="display:flex;align-items:center;gap:8px;font-weight:500;color:var(--muted)">' +
            '<input name="accept" type="checkbox" style="width:auto" required> I accept the Terms and Privacy Policy (demo).' +
          "</label>" +
          '<div class="modal-actions">' +
            '<button type="button" class="btn ghost" data-close>Cancel</button>' +
            '<button type="submit" class="btn primary">Create</button>' +
          "</div>" +
        "</form>");
    } else {
      openModal('' +
        "<h2>Sign in</h2>" +
        '<p class="muted">Demo sign-in. Password is not stored or verified.</p>' +
        '<form data-form="login">' +
          '<label>Username<input name="username" type="text" required autocomplete="username"></label>' +
          '<label>Password<input name="password" type="password" required autocomplete="current-password"></label>' +
          '<div class="modal-actions">' +
            '<button type="button" class="btn ghost" data-close>Cancel</button>' +
            '<button type="submit" class="btn primary">Sign in</button>' +
          "</div>" +
        "</form>");
    }
  }

  function openInfo(title, body) {
    openModal('<h2>' + title + '</h2><p class="muted">' + body + "</p>" +
      '<div class="modal-actions"><button type="button" class="btn primary" data-close>Got it</button></div>');
  }

  function confirmDo(opts) {
    openModal('' +
      "<h2>" + opts.title + "</h2>" +
      '<p class="muted">' + opts.body + "</p>" +
      '<div class="modal-actions">' +
        '<button type="button" class="btn ghost" data-close>Cancel</button>' +
        '<button type="button" class="btn primary" id="do-confirm">' + opts.label + "</button>" +
      "</div>");
    const btn = document.getElementById("do-confirm");
    btn.addEventListener("click", function () {
      btn.disabled = true;
      const res = perform(uid(), opts.run);
      if (res && res.ok) closeModal();
      else btn.disabled = false;
    });
  }

  function handleAction(action) {
    if (action === "buy-s") return openBuy("S");
    if (action === "buy-e") return openBuy("E");
    if (action === "transfer") return openTransfer();
    if (action === "withdraw") return openWithdraw();
    if (action === "logout") {
      state.session = false;
      save();
      render();
      return;
    }
    if (action === "renew-regular") {
      return confirmDo({
        title: "Renew Regular Creator",
        body: "Costs " + CONFIG.regularRenewalCost + " S-Coins for 6 months (demo).",
        label: "Renew now",
        run: renewRegular
      });
    }
    if (action === "upgrade-elite") {
      const fee = state.settings.eliteUpgradeFeeECoins;
      return confirmDo({
        title: "Upgrade to Elite Creator",
        body: fee == null
          ? "The upgrade fee is pending founder approval. Set a test fee in Settings first."
          : "Requires " + fee + " E-Coins (test fee) for 6 months. Includes a 5% marketplace discount.",
        label: "Upgrade (demo)",
        run: upgradeElite
      });
    }
    if (action === "renew-elite") {
      return confirmDo({
        title: "Renew Elite Creator",
        body: "Costs " + CONFIG.eliteRenewalCost + " E-Coins for 6 months (demo).",
        label: "Renew now",
        run: renewElite
      });
    }
    if (action === "reset") {
      return confirmDo({
        title: "Reset demo data",
        body: "This deletes the local demo account, balances and transactions on this device. This cannot be undone.",
        label: "Reset everything",
        run: resetDemo
      });
    }
    if (action === "terms") {
      return openInfo("Terms of Service",
        "This is a demonstration prototype. All balances, coins and transactions are simulated and have no monetary value. No real payments, withdrawals or financial services are provided. Do not use real sensitive information. The service is provided as-is for testing.");
    }
    if (action === "privacy") {
      return openInfo("Privacy Policy",
        "This demo stores your username, email and demo activity locally in your browser only. Nothing is sent to a server. Clearing site data or resetting the demo removes it. No real passwords are stored.");
    }
  }

  function handleForm(form) {
    const type = form.dataset.form;
    const submitBtn = form.querySelector('button[type="submit"]');
    let res = null;

    if (type === "register") {
      submitBtn.disabled = true;
      res = register({
        username: form.elements.username.value,
        email: form.elements.email.value,
        password: form.elements.password.value,
        accept: form.elements.accept.checked
      });
      if (res.ok) {
        currentView = "wallet";
        closeModal();
        render();
        toast(res.message, "success");
      } else {
        toast(res.message, "error");
        submitBtn.disabled = false;
      }
      return;
    }

    if (type === "login") {
      submitBtn.disabled = true;
      res = login({
        username: form.elements.username.value,
        password: form.elements.password.value
      });
      if (res.ok) {
        currentView = "wallet";
        closeModal();
        render();
        toast(res.message, "success");
      } else {
        toast(res.message, "error");
        submitBtn.disabled = false;
      }
      return;
    }

    if (type === "fee") {
      res = saveFee(form.elements.fee.value);
      if (!(res && res.ok)) toast((res && res.message) || "Could not save.", "error");
      return;
    }

    const req = form.dataset.req || uid();
    submitBtn.disabled = true;

    if (type === "buy") {
      res = perform(req, function () { return buy(form.dataset.coin, Number(form.elements.amount.value)); });
    } else if (type === "transfer") {
      res = perform(req, function () {
        return transfer(Number(form.elements.amount.value), form.elements.recipient.value.trim());
      });
    } else if (type === "withdraw") {
      res = perform(req, function () { return withdraw(Number(form.elements.amount.value)); });
    } else if (type === "market") {
      res = perform(req, function () { return marketPay(Number(form.elements.price.value)); });
    }

    if (res && res.ok) closeModal();
    else if (submitBtn) submitBtn.disabled = false;
  }

  document.addEventListener("click", function (e) {
    if (e.target.classList && e.target.classList.contains("overlay")) {
      closeModal();
      return;
    }
    const target = e.target.closest("[data-action],[data-view],[data-open-auth],[data-close]");
    if (!target) return;

    if (target.hasAttribute("data-close")) { closeModal(); return; }

    if (target.hasAttribute("data-open-auth")) {
      openAuth(target.getAttribute("data-open-auth"));
      return;
    }

    if (target.hasAttribute("data-view")) {
      currentView = target.getAttribute("data-view");
      render();
      return;
    }

    if (target.hasAttribute("data-action")) {
      handleAction(target.getAttribute("data-action"));
    }
  });

  document.addEventListener("submit", function (e) {
    const form = e.target;
    if (!form || !form.dataset || !form.dataset.form) return;
    e.preventDefault();
    handleForm(form);
  });

  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById("btn-install");
    if (btn) btn.classList.remove("hidden");
  });
  const installBtn = document.getElementById("btn-install");
  if (installBtn) {
    installBtn.addEventListener("click", function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.finally(function () { deferredPrompt = null; });
    });
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("service-worker.js").catch(function () {});
    });
  }

  load();
  render();
})();
