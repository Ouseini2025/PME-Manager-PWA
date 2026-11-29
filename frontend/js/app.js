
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

const originalDashboard = pageContent?.innerHTML ?? "";

// ==========================================
// 1. BASE DE DONNEES INDEXEDDB
// ==========================================

const DB_NAME = "PMEManagerDB";
const DB_VERSION = 2;
const SALES_STORE = "sales";
const PRODUCTS_STORE = "products";

function openDatabase() {
    return new Promise((resolve, reject) => {
        if (!("indexedDB" in window)) {
            reject(new Error("IndexedDB n'est pas disponible."));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = event => {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(SALES_STORE)) {
                const store = db.createObjectStore(SALES_STORE, {
                    keyPath: "id"
                });

                store.createIndex("date", "date", {
                    unique: false
                });
            }
        };

        request.onupgradeneeded = event => {
            const db = event.target.result;

            // Magasin des ventes : on conserve les données existantes
            if (!db.objectStoreNames.contains(SALES_STORE)) {
                const store = db.createObjectStore(SALES_STORE, {
                    keyPath: "id"
                });

                store.createIndex("date", "date", {
                    unique: false
                });
            }

            // Nouveau magasin des produits
            if (!db.objectStoreNames.contains(PRODUCTS_STORE)) {
                const productStore = db.createObjectStore(PRODUCTS_STORE, {
                    keyPath: "id"
                });

                productStore.createIndex("name", "name", {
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

// ==========================================
// 2. GESTION DES PRODUITS
// ==========================================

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

function showPage(pageName) {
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
        restoreSavedSales();

    } else if (pageName === "products") {
        renderProductsPage();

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

function updateDashboardMetrics(sales) {
    const totalRevenue = sales.reduce(
        (total, sale) => total + sale.amount,
        0
    );

    const totalCredits = sales
        .filter(sale => sale.payment === "Crédit")
        .reduce((total, sale) => total + sale.amount, 0);

    const revenueElement = document.querySelector("#metric-revenue");
    const salesCountElement = document.querySelector("#metric-sales-count");
    const creditsElement = document.querySelector("#metric-credit-total");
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

    if (chartTotalElement) {
        chartTotalElement.textContent = formatAmount(totalRevenue);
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

        updateDashboardMetrics(sales);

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


document.querySelector("#close-dialog")?.addEventListener("click", () => {
    saleDialog?.close();
});

saleForm?.addEventListener("submit", async event => {
    event.preventDefault();

    const client = document.querySelector("#sale-client").value.trim();
    const amount = Number(document.querySelector("#sale-amount").value);
    const payment = document.querySelector("#sale-payment").value;

    if (!client || !Number.isFinite(amount) || amount <= 0) {
        alert("Veuillez vérifier les informations de la vente.");
        return;
    }

    const sale = {
        id: crypto.randomUUID(),
        client,
        amount,
        payment,
        date: new Date().toISOString()
    };

    try {
        // Sauvegarde réelle dans IndexedDB.
        await saveSale(sale);

        // Affichage uniquement après confirmation de sauvegarde.
        const sales = await getAllSales();

        displaySale(sale);
        updateDashboardMetrics(sales);

        saleForm.reset();
        saleDialog.close();

        alert("Vente enregistrée avec succès !");

    } catch (error) {
        console.error("Erreur de sauvegarde :", error);

        alert(
            "Impossible d'enregistrer la vente.\n" +
            "Vérifiez votre navigateur et réessayez."
        );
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
    await restoreSavedSales();

    console.log("PME Manager : application initialisée.");
}

initializeApp();