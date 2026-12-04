
/* ==========================================
   PME MANAGER - INTERACTIONS
   Version 2 : sauvegarde avec IndexedDB
========================================== */

// ELEMENTS HTML

const sidebar = document.querySelector("#sidebar");
const menuToggle = document.querySelector("#menu-toggle");
const pageContent = document.querySelector("#page-content");
const breadcrumb = document.querySelector("#breadcrumb-current");

const saleDialog = document.querySelector("#sale-dialog");
const saleForm = document.querySelector("#sale-form");


const saleProductSelect = document.querySelector("#sale-product");
const saleQuantityInput = document.querySelector("#sale-quantity");
const saleUnitPriceInput = document.querySelector("#sale-unit-price");
const saleAmountInput = document.querySelector("#sale-amount");

// Charger les produits dans le formulaire de vente
let saleProducts = [];

async function loadSaleProducts() {
    const productSelect = document.querySelector("#sale-product");

    if (!productSelect) {
        throw new Error("Champ de sélection du produit introuvable.");
    }

    saleProducts = await getAllProducts();

    productSelect.innerHTML = `
        <option value="">Sélectionner un produit</option>
    `;

    saleProducts.forEach(product => {
        const option = document.createElement("option");

        option.value = product.id;
        option.textContent =
            `${product.name} | ${formatAmount(product.sellingPrice)} FCFA | Stock : ${product.quantity}`;

        option.disabled = Number(product.quantity) <= 0;

        productSelect.appendChild(option);
    });

    updateSaleTotal();
}
// Mettre à jour le prix et le montant total
function updateSaleTotal() {
    const product = saleProducts.find(
        item => String(item.id) === saleProductSelect.value
    );

    const quantity = Number(saleQuantityInput.value);

    if (!product || !Number.isInteger(quantity) || quantity < 1) {
        saleUnitPriceInput.value = "";
        saleAmountInput.value = "";
        return;
    }

    saleUnitPriceInput.value = product.sellingPrice;
    saleAmountInput.value = product.sellingPrice * quantity;
}

// Actualiser le calcul lors des changements
saleProductSelect.addEventListener("change", updateSaleTotal);
saleQuantityInput.addEventListener("input", updateSaleTotal);


const originalDashboard = pageContent?.innerHTML ?? "";

// ==========================================
// 1. BASE DE DONNEES INDEXEDDB
// ==========================================

const DB_NAME = "PMEManagerDB";
const DB_VERSION = 5;

const SALES_STORE = "sales";
const PRODUCTS_STORE = "products";
const CREDIT_STORE = "credits";
const EXPENSES_STORE = "expenses";

function openDatabase() {
    return new Promise((resolve, reject) => {
        if (!("indexedDB" in window)) {
            reject(new Error("IndexedDB n'est pas disponible."));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = event => {
            const db = event.target.result;

            // Magasin des ventes
            if (!db.objectStoreNames.contains(SALES_STORE)) {
                const salesStore = db.createObjectStore(SALES_STORE, {
                    keyPath: "id"
                });

                salesStore.createIndex("date", "date", {
                    unique: false
                });
            }

            // Magasin des produits
            if (!db.objectStoreNames.contains(PRODUCTS_STORE)) {
                const productStore = db.createObjectStore(PRODUCTS_STORE, {
                    keyPath: "id"
                });

                productStore.createIndex("name", "name", {
                    unique: false
                });
            }

            // Magasin des crédits clients
            if (!db.objectStoreNames.contains(CREDIT_STORE)) {
                    const creditStore = db.createObjectStore(CREDIT_STORE, {
                        keyPath: "id"
                    });

                    creditStore.createIndex("client", "client", {
                        unique: false
                    });

                    creditStore.createIndex("status", "status", {
                        unique: false
                    });

                    creditStore.createIndex("date", "createdAt", {
                        unique: false
                    });
            }

            // Magasin des dépenses
if (!db.objectStoreNames.contains(EXPENSES_STORE)) {
    const expenseStore = db.createObjectStore(EXPENSES_STORE, {
        keyPath: "id"
    });

    expenseStore.createIndex("date", "date", {
        unique: false
    });

    expenseStore.createIndex("category", "category", {
        unique: false
    });
}

        };   
        

        request.onsuccess = () => resolve(request.result);

        request.onerror = () => reject(request.error);
    });

             
}

async function saveSale(sale) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(SALES_STORE, "readwrite");
        const store = transaction.objectStore(SALES_STORE);

        store.add(sale);

        transaction.oncomplete = () => {
            db.close();
            resolve(sale);
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };

        transaction.onabort = () => {
            db.close();
            reject(transaction.error);
        };
    });
}



async function saveSaleWithStock(sale) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            [SALES_STORE, PRODUCTS_STORE, CREDIT_STORE],
            "readwrite"
        );

        const salesStore = transaction.objectStore(SALES_STORE);
        const productsStore = transaction.objectStore(PRODUCTS_STORE);
        const creditsStore = transaction.objectStore(CREDIT_STORE);

        let failure = null;

        const request = productsStore.get(sale.productId);

        request.onsuccess = () => {
            const product = request.result;

            if (!product) {
                failure = new Error("Produit introuvable.");
                transaction.abort();
                return;
            }

            const currentStock = Number(product.quantity);
            const quantitySold = Number(sale.quantity);

            if (quantitySold < 1 || currentStock < quantitySold) {
                failure = new Error("Stock insuffisant pour cette vente.");
                transaction.abort();
                return;
            }

            // Déduire la quantité vendue
            product.quantity = currentStock - quantitySold;

            productsStore.put(product);

            // Enregistrer la vente
            salesStore.add(sale);

            // Créer automatiquement un crédit si nécessaire
            if (sale.payment === "Crédit") {
                const credit = {
                    id: crypto.randomUUID(),
                    saleId: sale.id,
                    client: sale.client,
                    initialAmount: Number(sale.amount),
                    paidAmount: 0,
                    remainingAmount: Number(sale.amount),
                    status: "pending",
                    createdAt: sale.date,
                    payments: []
                };

                creditsStore.add(credit);
            }
        };

        request.onerror = () => {
            failure = request.error;
            transaction.abort();
        };

        transaction.oncomplete = () => {
            db.close();
            resolve(sale);
        };

        transaction.onabort = () => {
            db.close();
            reject(
                failure ||
                transaction.error ||
                new Error("La transaction a échoué.")
            );
        };

        transaction.onerror = () => {
            failure = transaction.error;
        };
    });
}



async function getAllSales() {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(SALES_STORE, "readonly");
        const request = transaction.objectStore(SALES_STORE).getAll();

        request.onsuccess = () => {
            const sales = request.result;

            db.close();

            sales.sort((a, b) => new Date(b.date) - new Date(a.date));

            resolve(sales);
        };

        request.onerror = () => {
            db.close();
            reject(request.error);
        };
    });
}


async function getAllCredits() {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            [CREDIT_STORE],
            "readonly"
        );

        const store = transaction.objectStore(CREDIT_STORE);
        const request = store.getAll();

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };

        transaction.oncomplete = () => {
            db.close();
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };

        transaction.onabort = () => {
            db.close();
            reject(transaction.error);
        };
    });
}


async function addCreditPayment(creditId, amount) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            [CREDIT_STORE],
            "readwrite"
        );

        const store = transaction.objectStore(CREDIT_STORE);
        const request = store.get(creditId);

        let failure = null;

        request.onsuccess = () => {
            const credit = request.result;

            if (!credit) {
                failure = new Error("Crédit introuvable.");
                transaction.abort();
                return;
            }

            const paymentAmount = Number(amount);
            const remaining = Number(credit.remainingAmount);

            if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
                failure = new Error("Montant de versement invalide.");
                transaction.abort();
                return;
            }

            if (paymentAmount > remaining) {
                failure = new Error(
                    "Le versement dépasse le montant restant."
                );
                transaction.abort();
                return;
            }

            credit.paidAmount =
                Number(credit.paidAmount) + paymentAmount;

            credit.remainingAmount =
                Number(credit.initialAmount) - credit.paidAmount;

            credit.status =
                credit.remainingAmount === 0 ? "paid" : "pending";

            if (!Array.isArray(credit.payments)) {
                credit.payments = [];
            }

            credit.payments.push({
                id: crypto.randomUUID(),
                amount: paymentAmount,
                date: new Date().toISOString()
            });

            store.put(credit);
        };

        request.onerror = () => {
            failure = request.error;
            transaction.abort();
        };

        transaction.oncomplete = () => {
            db.close();
            resolve();
        };

        transaction.onabort = () => {
            db.close();
            reject(
                failure ||
                transaction.error ||
                new Error("Impossible d'enregistrer le versement.")
            );
        };

        transaction.onerror = () => {
            failure = transaction.error;
        };
    });
}



// ==========================================
// 2. GESTION DES PRODUITS
// ==========================================

// ==========================================
// 3. GESTION DES DEPENSES
// ==========================================

// Enregistrer une dépense
async function saveExpense(expense) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            EXPENSES_STORE,
            "readwrite"
        );

        transaction.objectStore(EXPENSES_STORE).add(expense);

        transaction.oncomplete = () => {
            db.close();
            resolve(expense);
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };

        transaction.onabort = () => {
            db.close();
            reject(transaction.error);
        };
    });
}

// Récupérer toutes les dépenses
async function getAllExpenses() {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            EXPENSES_STORE,
            "readonly"
        );

        const request = transaction
            .objectStore(EXPENSES_STORE)
            .getAll();

        request.onsuccess = () => {
            const expenses = request.result;

            expenses.sort(
                (a, b) => new Date(b.date) - new Date(a.date)
            );

            resolve(expenses);
        };

        transaction.oncomplete = () => db.close();

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };
    });
}

// Modifier une dépense
async function updateExpense(expense) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            EXPENSES_STORE,
            "readwrite"
        );

        transaction.objectStore(EXPENSES_STORE).put(expense);

        transaction.oncomplete = () => {
            db.close();
            resolve(expense);
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };
    });
}

// Supprimer une dépense
async function deleteExpense(expenseId) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            EXPENSES_STORE,
            "readwrite"
        );

        transaction.objectStore(EXPENSES_STORE).delete(expenseId);

        transaction.oncomplete = () => {
            db.close();
            resolve(true);
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };
    });
}

// Enregistrer un nouveau produit
async function saveProduct(product) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(PRODUCTS_STORE, "readwrite");
        const store = transaction.objectStore(PRODUCTS_STORE);

        store.add(product);

        transaction.oncomplete = () => {
            db.close();
            resolve(product);
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };

        transaction.onabort = () => {
            db.close();
            reject(transaction.error);
        };
    });
}

// Récupérer tous les produits
async function getAllProducts() {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(PRODUCTS_STORE, "readonly");
        const request = transaction.objectStore(PRODUCTS_STORE).getAll();

        request.onsuccess = () => {
            const products = request.result;

            products.sort((a, b) => a.name.localeCompare(b.name));

            db.close();
            resolve(products);
        };

        request.onerror = () => {
            db.close();
            reject(request.error);
        };
    });
}

// Modifier un produit existant
async function updateProduct(product) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(PRODUCTS_STORE, "readwrite");
        const store = transaction.objectStore(PRODUCTS_STORE);

        store.put(product);

        transaction.oncomplete = () => {
            db.close();
            resolve(product);
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };

        transaction.onabort = () => {
            db.close();
            reject(transaction.error);
        };
    });
}

// Supprimer un produit
async function deleteProduct(productId) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(PRODUCTS_STORE, "readwrite");
        const store = transaction.objectStore(PRODUCTS_STORE);

        store.delete(productId);

        transaction.oncomplete = () => {
            db.close();
            resolve(true);
        };

        transaction.onerror = () => {
            db.close();
            reject(transaction.error);
        };

        transaction.onabort = () => {
            db.close();
            reject(transaction.error);
        };
    });
}


document.addEventListener("click", async event => {
    const button = event.target.closest(".add-credit-payment");
    const closeButton = event.target.closest("#close-payment-dialog");

    const dialog = document.querySelector("#payment-dialog");

    if (closeButton) {
        dialog?.close();
        return;
    }

    if (!button) return;

    const credits = await getAllCredits();

    const credit = credits.find(
        item => String(item.id) === button.dataset.creditId
    );

    if (!credit) {
        alert("Crédit introuvable.");
        return;
    }

    document.querySelector("#payment-credit-id").value = credit.id;

    document.querySelector("#payment-client").textContent =
        `Client : ${credit.client}`;

    document.querySelector("#payment-remaining").textContent =
        `Reste à payer : ${formatAmount(credit.remainingAmount)} FCFA`;

    document.querySelector("#payment-amount").value = "";

    dialog.showModal();
});


document.querySelector("#payment-form")?.addEventListener(
    "submit",
    async event => {
        event.preventDefault();

        const creditId =
            document.querySelector("#payment-credit-id").value;

        const amount =
            Number(document.querySelector("#payment-amount").value);

        try {
            await addCreditPayment(creditId, amount);

            document.querySelector("#payment-dialog").close();

            await renderCreditsPage();

            alert("Versement enregistré avec succès !");
        } catch (error) {
            console.error("Erreur de versement :", error);
            alert(error.message);
        }
    }
);


// ==========================================
// AFFICHAGE DU CATALOGUE PRODUITS
// ==========================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

async function renderProductsPage() {
    const products = await getAllProducts();

    const totalProducts = products.length;

    const totalQuantity = products.reduce(
        (total, product) => total + Number(product.quantity || 0),
        0
    );

    const lowStock = products.filter(
        product => Number(product.quantity) <= 5
    ).length;

    pageContent.innerHTML = `
        <section class="welcome-section">
            <div>
                <span class="eyebrow">GESTION / INVENTAIRE</span>
                <h1>Produits <em>& stock.</em></h1>
                <p>Gardez le contrôle sur votre catalogue et vos disponibilités.</p>
            </div>
        </section>

        <section class="metrics-grid">
            <article class="metric-card">
                <span class="metric-label">RÉFÉRENCES PRODUITS</span>
                <strong>${totalProducts}</strong>
                <span class="metric-note">Produits enregistrés</span>
            </article>

            <article class="metric-card">
                <span class="metric-label">UNITÉS EN STOCK</span>
                <strong>${totalQuantity}</strong>
                <span class="metric-note">Quantité totale disponible</span>
            </article>

            <article class="metric-card">
                <span class="metric-label">STOCKS FAIBLES</span>
                <strong>${lowStock}</strong>
                <span class="metric-note">5 unités ou moins</span>
            </article>
        </section>

        <section class="panel">
            <div class="panel-heading">
                <div>
                    <span class="eyebrow">INVENTAIRE</span>
                    <h2>Catalogue des produits</h2>
                </div>
                <button class="primary-button" id="add-product">
                   ＋ Ajouter un produit
                </button>
            </div>

            <div class="table-wrapper">
                <table>
                    <thead>
                        <tr>
                            <th>Produit</th>
                            <th>Référence</th>
                            <th>Prix de vente</th>
                            <th>Quantité</th>
                            <th>État du stock</th>
                            <th>Actions</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${products.length === 0
            ? `<tr>
                                    <td colspan="5">
                                        Aucun produit enregistré pour le moment.
                                    </td>
                                   </tr>`
            : products.map(product => {
                const quantity = Number(product.quantity);
                const stockStatus = quantity <= 5
                    ? "Stock faible"
                    : "Disponible";

                return `
    <tr>
        <td>${escapeHTML(product.name)}</td>
        <td>${escapeHTML(product.reference || "—")}</td>
        <td>${formatAmount(product.sellingPrice)} FCFA</td>
        <td>${quantity}</td>
        <td>
            <span class="status ${quantity <= 5 ? "pending" : "paid"}">
                ${stockStatus}
            </span>
        </td>
        <td>
            <button type="button"
                class="edit-product"
                data-id="${escapeHTML(String(product.id))}">
                Modifier
            </button>

            <button type="button"
                class="delete-product"
                data-id="${escapeHTML(String(product.id))}">
                Supprimer
            </button>
        </td>
    </tr>
`;
            }).join("")
        }
                    </tbody>
                </table>
            </div>
        </section>

        <dialog id="product-dialog" class="sale-dialog">
    <form id="product-form" class="dialog-form">

        <div class="panel-heading">
            <div>
                <span class="eyebrow">INVENTAIRE</span>
                <h2 id="product-dialog-title">Nouveau produit</h2>
            </div>

            <button type="button" id="close-product-dialog">
                ✕
            </button>
        </div>

        <label>
            Nom du produit
            <input type="text" name="name" required
                placeholder="Ex : Ordinateur Lenovo">
        </label>

        <label>
            Référence
            <input type="text" name="reference" required
                placeholder="Ex : LEN-001">
        </label>

        <label>
            Prix d'achat (FCFA)
            <input type="number" name="purchasePrice"
                min="0" step="1" required>
        </label>

        <label>
            Prix de vente (FCFA)
            <input type="number" name="sellingPrice"
                min="1" step="1" required>
        </label>

        <label>
            Quantité initiale
            <input type="number" name="quantity"
                min="0" step="1" required>
        </label>

        <div class="dialog-actions">
            <button type="button" id="cancel-product">
                Annuler
            </button>

            <button type="submit" class="primary-button" id="save-product">
                Enregistrer le produit
            </button>
        </div>

    </form>
</dialog>

    `;
}


async function renderCreditsPage() {
    const credits = await getAllCredits();

    pageContent.innerHTML = `
        <section class="welcome-section">
            <div>
                <h1>Crédits clients</h1>
                <p>Suivez les dettes et les remboursements de vos clients.</p>
            </div>
        </section>

        <section class="panel">
            <div class="panel-heading">
                <div>
                    <h2>Suivi des crédits</h2>
                    <p>${credits.length} dossier(s) enregistré(s)</p>
                </div>
            </div>

            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Client</th>
                            <th>Montant initial</th>
                            <th>Déjà payé</th>
                            <th>Reste à payer</th>
                            <th>Statut</th>
                            <th>Actions</th>
                        </tr>
                    </thead>
                    <tbody id="credits-table-body"></tbody>
                </table>
            </div>
        </section>
    `;

    const tableBody = document.querySelector("#credits-table-body");

    if (credits.length === 0) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 6;
        cell.textContent = "Aucun crédit client enregistré.";

        row.appendChild(cell);
        tableBody.appendChild(row);
        return;
    }

    credits.forEach(credit => {
        const row = document.createElement("tr");

        const values = [
            credit.client,
            `${formatAmount(credit.initialAmount)} FCFA`,
            `${formatAmount(credit.paidAmount)} FCFA`,
            `${formatAmount(credit.remainingAmount)} FCFA`
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");

        const actionCell = document.createElement("td");

if (credit.status !== "paid") {
    const paymentButton = document.createElement("button");

    paymentButton.textContent = "Enregistrer un versement";
    paymentButton.className = "secondary-button";
    paymentButton.dataset.creditId = credit.id;
    paymentButton.classList.add("add-credit-payment");

    actionCell.appendChild(paymentButton);
} else {
    actionCell.textContent = "Aucune action";
}

row.appendChild(actionCell);

        const status = document.createElement("span");

        status.textContent =
            credit.status === "paid" ? "Soldé" : "En attente";

        status.className =
            credit.status === "paid" ? "status-paid" : "status-pending";

        statusCell.appendChild(status);
        row.appendChild(statusCell);

        tableBody.appendChild(row);
    });
}

function createExpenseDialog() {
    const existingDialog = document.querySelector("#expense-dialog");

    if (existingDialog) existingDialog.remove();

    const dialog = document.createElement("dialog");

    dialog.id = "expense-dialog";
    dialog.className = "sale-dialog";

    dialog.innerHTML = `
        <form id="expense-form" class="dialog-form">

            <div class="panel-heading">
                <div>
                    <span class="eyebrow">GESTION FINANCIÈRE</span>
                    <h2>Nouvelle dépense</h2>
                </div>

                <button type="button" id="close-expense-dialog">
                    ✕
                </button>
            </div>

            <label>
                Description
                <input
                    type="text"
                    name="description"
                    placeholder="Ex : Achat de fournitures"
                    required
                >
            </label>

            <label>
                Catégorie
                <select name="category" required>
                    <option value="">Choisir une catégorie</option>
                    <option value="Transport">Transport</option>
                    <option value="Loyer">Loyer</option>
                    <option value="Électricité">Électricité</option>
                    <option value="Eau">Eau</option>
                    <option value="Fournitures">Fournitures</option>
                    <option value="Salaires">Salaires</option>
                    <option value="Achats marchandises">Achats marchandises</option>
                    <option value="Entretien">Entretien</option>
                    <option value="Autres">Autres</option>
                </select>
            </label>

            <label>
                Montant (FCFA)
                <input
                    type="number"
                    name="amount"
                    min="1"
                    step="1"
                    placeholder="Ex : 15000"
                    required
                >
            </label>

            <label>
                Date de la dépense
                <input
                    type="date"
                    name="date"
                    required
                    value="${new Date().toISOString().slice(0, 10)}"
                >
            </label>

            <div class="dialog-actions">
                <button type="button" id="cancel-expense">
                    Annuler
                </button>

                <button type="submit" class="primary-button">
                    Enregistrer la dépense
                </button>
            </div>

        </form>
    `;

    document.body.appendChild(dialog);

    return dialog;
}

// ==========================================
// AFFICHAGE DU MODULE DEPENSES
// ==========================================

async function renderExpensesPage() {
    const expenses = await getAllExpenses();

    const totalExpenses = expenses.reduce(
        (total, expense) => total + Number(expense.amount),
        0
    );

    pageContent.innerHTML = `
        <section class="welcome-section">
            <div>
                <span class="eyebrow">GESTION / FINANCES</span>
                <h1>Dépenses <em>& charges.</em></h1>
                <p>Gardez une vision claire des sorties d'argent de votre entreprise.</p>
            </div>
        </section>

        <section class="metrics-grid">

            <article class="metric-card">
                <span class="metric-label">DÉPENSES TOTALES</span>
                <strong>${formatAmount(totalExpenses)} FCFA</strong>
                <span class="metric-note">Montant cumulé</span>
            </article>

            <article class="metric-card">
                <span class="metric-label">OPÉRATIONS</span>
                <strong>${expenses.length}</strong>
                <span class="metric-note">Dépenses enregistrées</span>
            </article>

        </section>

        <section class="panel">

            <div class="panel-heading">
                <div>
                    <span class="eyebrow">SUIVI FINANCIER</span>
                    <h2>Historique des dépenses</h2>
                </div>

                <button class="primary-button" id="add-expense">
                    ＋ Nouvelle dépense
                </button>
            </div>

            <div class="table-wrapper">
                <table>
                    <thead>
                        <tr>
                            <th>Description</th>
                            <th>Catégorie</th>
                            <th>Date</th>
                            <th>Montant</th>
                            <th>Actions</th>
                        </tr>
                    </thead>

                    <tbody>
                        ${expenses.length === 0
                            ? `
                                <tr>
                                    <td colspan="5">
                                        Aucune dépense enregistrée.
                                    </td>
                                </tr>
                            `
                            : expenses.map(expense => `
                                <tr>
                                    <td>${escapeHTML(expense.description)}</td>
                                    <td>${escapeHTML(expense.category)}</td>
                                    <td>${new Date(expense.date).toLocaleDateString("fr-FR")}</td>
                                    <td>${formatAmount(expense.amount)} FCFA</td>
                                    <td>
                                        <button class="edit-expense"
                                            data-id="${escapeHTML(expense.id)}">
                                            Modifier
                                        </button>

                                        <button class="delete-expense"
                                            data-id="${escapeHTML(expense.id)}">
                                            Supprimer
                                        </button>
                                    </td>
                                </tr>
                            `).join("")
                        }
                    </tbody>
                </table>
            </div>

        </section>

    `;
}

function createExpenseDialog() {
    const existingDialog = document.querySelector("#expense-dialog");

    if (existingDialog) existingDialog.remove();

    const dialog = document.createElement("dialog");

    dialog.id = "expense-dialog";
    dialog.className = "sale-dialog";

    dialog.innerHTML = `
        <form id="expense-form" class="dialog-form">

            <div class="panel-heading">
                <div>
                    <span class="eyebrow">GESTION FINANCIÈRE</span>
                    <h2>Nouvelle dépense</h2>
                </div>

                <button type="button" id="close-expense-dialog">
                    ✕
                </button>
            </div>

            <label>
                Description
                <input
                    type="text"
                    name="description"
                    placeholder="Ex : Achat de fournitures"
                    required
                >
            </label>

            <label>
                Catégorie
                <select name="category" required>
                    <option value="">Choisir une catégorie</option>
                    <option value="Transport">Transport</option>
                    <option value="Loyer">Loyer</option>
                    <option value="Électricité">Électricité</option>
                    <option value="Eau">Eau</option>
                    <option value="Fournitures">Fournitures</option>
                    <option value="Salaires">Salaires</option>
                    <option value="Achats marchandises">Achats marchandises</option>
                    <option value="Entretien">Entretien</option>
                    <option value="Autres">Autres</option>
                </select>
            </label>

            <label>
                Montant (FCFA)
                <input
                    type="number"
                    name="amount"
                    min="1"
                    step="1"
                    placeholder="Ex : 15000"
                    required
                >
            </label>

            <label>
                Date de la dépense
                <input
                    type="date"
                    name="date"
                    required
                    value="${new Date().toISOString().slice(0, 10)}"
                >
            </label>

            <div class="dialog-actions">
                <button type="button" id="cancel-expense">
                    Annuler
                </button>

                <button type="submit" class="primary-button">
                    Enregistrer la dépense
                </button>
            </div>

        </form>
    `;

    document.body.appendChild(dialog);

    return dialog;
}

// ==========================================
// 2. NAVIGATION
// ==========================================

const pages = {
    dashboard: {
        title: "Vue générale",
        description: "Retrouvez ici les indicateurs de votre entreprise."
    },
    products: {
        title: "Produits & stock",
        description: "Ce module accueillera le catalogue des produits, les quantités disponibles et les mouvements de stock."
    },
    sales: {
        title: "Ventes",
        description: "Ce module permettra d'enregistrer et de consulter les ventes de votre entreprise."
    },
    clients: {
        title: "Clients",
        description: "Retrouvez les informations et l'historique de vos clients."
    },
    credits: {
        title: "Crédits clients",
        description: "Suivez les sommes dues, les paiements partiels et les remboursements."
    },
    expenses: {
        title: "Dépenses",
        description: "Enregistrez et analysez les dépenses de votre entreprise."
    },
    reports: {
        title: "Rapports",
        description: "Consultez les rapports financiers et commerciaux."
    },
    intelligence: {
        title: "Intelligence",
        description: "Les analyses et recommandations intelligentes seront intégrées ici."
    },
    settings: {
        title: "Paramètres",
        description: "Configurez votre entreprise et les préférences de votre compte."
    }
};

async function showPage(pageName) {
    const page = pages[pageName];

    if (!page || !pageContent) return;

    document.querySelectorAll(".nav-item[data-page]")
        .forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.page === pageName
            );
        });

    if (breadcrumb) {
        breadcrumb.textContent = page.title;
    }

    if (pageName === "dashboard") {
    pageContent.innerHTML = originalDashboard;

    await restoreSavedSales();
    await updateDashboardStock();
} else if (pageName === "products") {
    await renderProductsPage();

} else if (pageName === "credits") {
    await renderCreditsPage();

} else if (pageName === "expenses") {
    await renderExpensesPage();

} else {
        pageContent.innerHTML = `
            <section class="welcome-section">
                <div>
                    <span class="eyebrow">PME MANAGER / GESTION</span>
                    <h1>${page.title}</h1>
                    <p>${page.description}</p>
                </div>
            </section>

            <section class="module-placeholder">
                <span class="eyebrow">ESPACE DE TRAVAIL</span>
                <h2>${page.title}</h2>
                <p>
                    Ce module est prévu dans l'architecture de PME Manager.
                    Sa construction fonctionnelle sera réalisée progressivement.
                </p>
            </section>
        `;
    }

    sidebar?.classList.remove("open");
}

document.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
        showPage(button.dataset.page);
    });
});

// ==========================================
// 3. MENU MOBILE
// ==========================================

menuToggle?.addEventListener("click", () => {
    sidebar?.classList.toggle("open");
});

document.addEventListener("click", event => {
    if (!sidebar || !menuToggle) return;

    const clickedInsideSidebar = sidebar.contains(event.target);
    const clickedMenu = menuToggle.contains(event.target);

    if (!clickedInsideSidebar && !clickedMenu) {
        sidebar.classList.remove("open");
    }
});

// ==========================================
// 4. AFFICHAGE DES VENTES
// ==========================================

function formatAmount(amount) {
    return new Intl.NumberFormat("fr-FR").format(amount);
}

// ==========================================
// CALCUL DES INDICATEURS DU TABLEAU DE BORD
// ==========================================


async function updateDashboardMetrics(sales) {
    const totalRevenue = sales.reduce(
        (total, sale) => total + Number(sale.amount || 0),
        0
    );

    const totalCredits = sales
        .filter(sale => sale.payment === "Crédit")
        .reduce((total, sale) => total + Number(sale.amount || 0), 0);

    // Récupération des dépenses enregistrées
    const expenses = await getAllExpenses();

    const totalExpenses = expenses.reduce(
        (total, expense) => total + Number(expense.amount || 0),
        0
    );

    const commercialBalance = totalRevenue - totalExpenses;
    const revenueElement = document.querySelector("#metric-revenue");
    const salesCountElement = document.querySelector("#metric-sales-count");
    const creditsElement = document.querySelector("#metric-credit-total");
    const expensesElement = document.querySelector("#metric-expenses");
    const balanceElement = document.querySelector("#metric-balance");
    const chartTotalElement = document.querySelector("#chart-total-value");

    if (revenueElement) {
        revenueElement.innerHTML =
            `${formatAmount(totalRevenue)} <small>FCFA</small>`;
    }

    if (salesCountElement) {
        salesCountElement.textContent = sales.length;
    }

    if (creditsElement) {
        creditsElement.innerHTML =
            `${formatAmount(totalCredits)} <small>FCFA</small>`;
    }

    if (expensesElement) {
        expensesElement.innerHTML =
            `${formatAmount(totalExpenses)} <small>FCFA</small>`;
    }

    if (balanceElement) {
    balanceElement.innerHTML =
        `${formatAmount(commercialBalance)} <small>FCFA</small>`;
}

    if (chartTotalElement) {
        chartTotalElement.textContent = formatAmount(totalRevenue);
    }
}



// ==========================================
// MISE À JOUR DU PANNEAU DE STOCK
// ==========================================

async function updateDashboardStock() {
    try {
        const db = await openDatabase();

        const products = await new Promise((resolve, reject) => {
            const transaction = db.transaction("products", "readonly");
            const request = transaction.objectStore("products").getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

        const lowStockProducts = products.filter(
            product => Number(product.quantity) <= 5
        );

        const productCount = document.querySelector("#stock-product-count");
        const lowCount = document.querySelector("#stock-low-count");
        const alertCount = document.querySelector("#stock-alert-count");
        const stockList = document.querySelector("#dashboard-stock-list");

        if (productCount) {
            productCount.textContent = products.length;
        }

        if (lowCount) {
            lowCount.textContent = lowStockProducts.length;
        }

        if (alertCount) {
            alertCount.textContent =
                `${lowStockProducts.length} alerte${lowStockProducts.length > 1 ? "s" : ""}`;
        }

        if (stockList) {
            stockList.replaceChildren();

            if (lowStockProducts.length === 0) {
                const message = document.createElement("p");
                message.textContent = "Aucun stock faible pour le moment.";
                stockList.appendChild(message);
            } else {
                lowStockProducts.forEach(product => {
                    const item = document.createElement("div");
                    item.className = "stock-item";

                    const symbol = document.createElement("div");
                    symbol.className = "product-symbol";
                    symbol.textContent = (product.name || "PR").slice(0, 2).toUpperCase();

                    const info = document.createElement("div");
                    info.className = "product-info";

                    const name = document.createElement("strong");
                    name.textContent = product.name || "Produit sans nom";

                    const reference = document.createElement("small");
                    reference.textContent = `Référence : ${product.reference || "Non renseignée"}`;

                    info.append(name, reference);

                    const quantity = document.createElement("div");
                    quantity.className = "stock-quantity warning";
                    quantity.textContent = `${product.quantity} unité${Number(product.quantity) > 1 ? "s" : ""}`;

                    item.append(symbol, info, quantity);
                    stockList.appendChild(item);
                });
            }
        }

    } catch (error) {
        console.error("Erreur lors du chargement du stock :", error);
    }
}


function createSaleRow(sale) {
    const row = document.createElement("tr");

    row.dataset.saleId = sale.id;

    const paymentLabel = sale.payment === "Crédit"
        ? "Crédit"
        : sale.payment === "Espèces"
            ? "Payée"
            : "Mobile Money";

    const values = [
        "Vente",
        sale.client,
        new Date(sale.date).toLocaleDateString("fr-FR"),
        `${formatAmount(sale.amount)} FCFA`
    ];

    values.forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
    });

    const statusCell = document.createElement("td");
    const status = document.createElement("span");

    status.className = sale.payment === "Crédit"
        ? "status pending"
        : "status paid";

    status.textContent = paymentLabel;

    statusCell.appendChild(status);
    row.appendChild(statusCell);

    return row;
}

function getSalesTableBody() {
    return document.querySelector("#page-content tbody");
}

function displaySale(sale) {
    const tableBody = getSalesTableBody();

    if (!tableBody) {
        console.warn("Tableau des ventes introuvable.");
        return;
    }

    // Evite d'afficher deux fois la même vente.
    if (tableBody.querySelector(`[data-sale-id="${sale.id}"]`)) {
        return;
    }

    tableBody.prepend(createSaleRow(sale));
}

async function restoreSavedSales() {
    try {
        const sales = await getAllSales();

        const tableBody = getSalesTableBody();

        if (tableBody) {
            tableBody.innerHTML = "";
            sales.forEach(displaySale);
        }

        await updateDashboardMetrics(sales);

        console.log(`${sales.length} vente(s) restaurée(s).`);

    } catch (error) {
        console.error("Erreur de restauration :", error);
    }
}

async function initializeApp() {
    try {
        await restoreSavedSales();

        console.log("PME Manager : base de données connectée.");

    } catch (error) {
        console.error("Initialisation impossible :", error);
    }
}

// ==========================================
// 5. NOUVELLE VENTE
// ==========================================

// Le bouton reste fonctionnel même après un changement de page.

document.addEventListener("click", async event => {
    const addButton = event.target.closest("#add-product");
    const closeButton = event.target.closest("#close-product-dialog");
    const cancelButton = event.target.closest("#cancel-product");
    const editButton = event.target.closest(".edit-product");
    const deleteButton = event.target.closest(".delete-product");

    const dialog = document.querySelector("#product-dialog");
    const form = document.querySelector("#product-form");

    if (addButton) {
        form.reset();
        delete form.dataset.productId;

        document.querySelector("#product-dialog-title").textContent =
            "Nouveau produit";

        document.querySelector("#save-product").textContent =
            "Enregistrer le produit";

        dialog.showModal();
    }

    if (closeButton || cancelButton) {
        dialog?.close();
    }

    if (editButton) {
        const products = await getAllProducts();
        const product = products.find(
            item => String(item.id) === editButton.dataset.id
        );

        if (!product) {
            alert("Produit introuvable.");
            return;
        }

        form.reset();
        form.dataset.productId = product.id;

        form.elements.name.value = product.name;
        form.elements.reference.value = product.reference;
        form.elements.purchasePrice.value = product.purchasePrice;
        form.elements.sellingPrice.value = product.sellingPrice;
        form.elements.quantity.value = product.quantity;

        document.querySelector("#product-dialog-title").textContent =
            "Modifier le produit";

        document.querySelector("#save-product").textContent =
            "Enregistrer les modifications";

        dialog.showModal();
    }

    if (deleteButton) {
        const confirmed = confirm(
            "Voulez-vous vraiment supprimer ce produit ?"
        );

        if (!confirmed) return;

        try {
            await deleteProduct(deleteButton.dataset.id);
            await renderProductsPage();
            alert("Produit supprimé avec succès !");
        } catch (error) {
            console.error(error);
            alert("Impossible de supprimer ce produit.");
        }
    }
});


document.addEventListener("submit", async event => {
    if (!event.target.matches("#product-form")) return;

    event.preventDefault();

    const form = event.target;
    const formData = new FormData(form);
    const productId = form.dataset.productId;

    const products = await getAllProducts();

    const product = {
        id: productId || crypto.randomUUID(),
        name: formData.get("name").trim(),
        reference: formData.get("reference").trim(),
        purchasePrice: Number(formData.get("purchasePrice")),
        sellingPrice: Number(formData.get("sellingPrice")),
        quantity: Number(formData.get("quantity")),
        createdAt: productId
            ? products.find(item => String(item.id) === productId)?.createdAt
            : new Date().toISOString()
    };

    if (
        !product.name ||
        !product.reference ||
        !Number.isFinite(product.purchasePrice) ||
        product.purchasePrice < 0 ||
        !Number.isFinite(product.sellingPrice) ||
        product.sellingPrice <= 0 ||
        !Number.isInteger(product.quantity) ||
        product.quantity < 0
    ) {
        alert("Veuillez vérifier les informations du produit.");
        return;
    }

    const duplicate = products.some(item =>
        item.reference.toLowerCase() === product.reference.toLowerCase() &&
        String(item.id) !== String(product.id)
    );

    if (duplicate) {
        alert("Cette référence existe déjà.");
        return;
    }

    try {
        if (productId) {
            await updateProduct(product);
        } else {
            await saveProduct(product);
        }

        document.querySelector("#product-dialog")?.close();

        await renderProductsPage();

        alert(
            productId
                ? "Produit modifié avec succès !"
                : "Produit enregistré avec succès !"
        );

    } catch (error) {
        console.error("Erreur produit :", error);
        alert("Une erreur est survenue.");
    }
});


// OUVERTURE DE LA FENÊTRE NOUVELLE VENTE

document.addEventListener("click", async event => {
    const newSaleButton = event.target.closest("#new-sale");

    if (!newSaleButton) return;

    const dialog = document.querySelector("#sale-dialog");

    if (!dialog) {
        console.error("Fenêtre de vente introuvable.");
        return;
    }

    try {
        await loadSaleProducts();

        if (!dialog.open) {
            dialog.showModal();
        }

    } catch (error) {
        console.error("Erreur ouverture vente :", error);
        alert("Impossible d'ouvrir la fenêtre de vente.");
    }
});


document.querySelector("#close-dialog")?.addEventListener("click", () => {
    saleDialog?.close();
});


saleForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const client = document.querySelector("#sale-client").value.trim();
    const productId = saleProductSelect.value;
    const quantity = Number(saleQuantityInput.value);
    const payment = document.querySelector("#sale-payment").value;

    const product = saleProducts.find(
        item => String(item.id) === productId
    );

    if (!client || !product || !Number.isInteger(quantity) || quantity < 1) {
        alert("Veuillez vérifier les informations de la vente.");
        return;
    }

    if (Number(product.quantity) < quantity) {
        alert("Stock insuffisant pour ce produit.");
        return;
    }

    const amount = Number(product.sellingPrice) * quantity;

    const sale = {
        id: crypto.randomUUID(),
        client,
        productId: product.id,
        productName: product.name,
        quantity,
        unitPrice: Number(product.sellingPrice),
        amount,
        payment,
        date: new Date().toISOString()
    };

    try {
        await saveSaleWithStock(sale);

        const sales = await getAllSales();

        displaySale(sale);
        updateDashboardMetrics(sales);

        saleForm.reset();
        saleDialog.close();

        await renderProductsPage();

        alert("Vente enregistrée ! Le stock a été mis à jour.");

    } catch (error) {
        console.error("Erreur de vente :", error);

        alert(error.message || "Impossible d'enregistrer la vente.");
    }
});


// ==========================================
// 6. GRAPHIQUE
// ==========================================

document.addEventListener("change", event => {
    if (!event.target.matches("#chart-period")) return;

    const chartPeriod = event.target;
    const bars = document.querySelectorAll(".bar");

    const monthlyHeights = [35, 53, 43, 72, 88];
    const weeklyHeights = [30, 45, 65, 40, 90];

    const selectedHeights = chartPeriod.value === "week"
        ? weeklyHeights
        : monthlyHeights;

    bars.forEach((bar, index) => {
        if (selectedHeights[index] !== undefined) {
            bar.style.setProperty(
                "--height",
                `${selectedHeights[index]}%`
            );
        }
    });

    document.querySelectorAll(".chart-column span")
        .forEach((label, index) => {
            label.textContent = chartPeriod.value === "week"
                ? ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven."][index]
                : ["Juil.", "Août", "Sept.", "Oct.", "Nov."][index];
        });
});



// ==========================================
// 7. INITIALISATION
// ==========================================

async function initializeApp() {
    try {
        await restoreSavedSales();
        await updateDashboardStock();

        console.log("PME Manager : application initialisée.");

    } catch (error) {
        console.error("Initialisation impossible :", error);
    }
}

document.addEventListener("DOMContentLoaded", initializeApp);

// ==========================================
// EVENEMENTS DU MODULE DEPENSES
// ==========================================

// Ouvrir le formulaire
document.addEventListener("click", event => {
    const addButton = event.target.closest("#add-expense");
    const closeButton = event.target.closest("#close-expense-dialog");
    const cancelButton = event.target.closest("#cancel-expense");

    if (addButton) {
        const dialog = createExpenseDialog();
        dialog.showModal();
    }

    if (closeButton || cancelButton) {
        document.querySelector("#expense-dialog")?.close();
    }
});


// Enregistrer une dépense
document.addEventListener("submit", async event => {
    if (!event.target.matches("#expense-form")) return;

    event.preventDefault();

    const form = event.target;
    const formData = new FormData(form);

    const expense = {
        id: form.dataset.expenseId || crypto.randomUUID(),
        description: formData.get("description").trim(),
        category: formData.get("category"),
        amount: Number(formData.get("amount")),
        date: new Date(
            `${formData.get("date")}T12:00:00`
        ).toISOString(),
        createdAt: new Date().toISOString()
    };

    if (
        !expense.description ||
        !expense.category ||
        !Number.isFinite(expense.amount) ||
        expense.amount <= 0 ||
        !formData.get("date")
    ) {
        alert("Veuillez vérifier les informations de la dépense.");
        return;
    }

    try {
        if (form.dataset.expenseId) {
    await updateExpense(expense);
} else {
    await saveExpense(expense);
}

        document.querySelector("#expense-dialog")?.close();

        await renderExpensesPage();

        alert("Dépense enregistrée avec succès !");

    } catch (error) {
        console.error("Erreur dépense :", error);
        alert("Impossible d'enregistrer la dépense.");
    }
});

// ==========================================
// MODIFIER ET SUPPRIMER UNE DEPENSE
// ==========================================

document.addEventListener("click", async event => {
    const editButton = event.target.closest(".edit-expense");
    const deleteButton = event.target.closest(".delete-expense");

    // MODIFIER UNE DEPENSE
    if (editButton) {
        const expenses = await getAllExpenses();

        const expense = expenses.find(
            item => String(item.id) === editButton.dataset.id
        );

        if (!expense) {
            alert("Dépense introuvable.");
            return;
        }

        const dialog = createExpenseDialog();
        const form = dialog.querySelector("#expense-form");

        form.elements.description.value = expense.description;
        form.elements.category.value = expense.category;
        form.elements.amount.value = expense.amount;
        form.elements.date.value = expense.date.slice(0, 10);

        form.dataset.expenseId = expense.id;

        dialog.querySelector("h2").textContent = "Modifier la dépense";

        dialog.querySelector('button[type="submit"]').textContent =
            "Enregistrer les modifications";

        dialog.showModal();
    }

    // SUPPRIMER UNE DEPENSE
    if (deleteButton) {
        const confirmed = confirm(
            "Voulez-vous vraiment supprimer cette dépense ?"
        );

        if (!confirmed) return;

        try {
            await deleteExpense(deleteButton.dataset.id);

            await renderExpensesPage();

            alert("Dépense supprimée avec succès !");

        } catch (error) {
            console.error(error);
            alert("Impossible de supprimer cette dépense.");
        }
    }
});