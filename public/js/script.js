const startingMinutes = 50;
let time = startingMinutes * 60;

const timer = document.getElementById('timer');

if (timer) setInterval(updateCountdown, 1000);

function updateCountdown() {
    const minutes = Math.floor(time / 60);
    let seconds = time % 60;

    seconds = seconds < 10 ? '0' + seconds : seconds;

    timer.innerHTML = `${minutes}:${seconds}`;

    time--;

    // 🔁 Restart when timer reaches 00:00
    if (time < 0) {
        time = startingMinutes * 60;
    }
}

const categoryIconsRow = document.querySelector('.home-categories');
const categoryNamesRow = document.querySelector('.sticky-category-names');

if (categoryIconsRow && categoryNamesRow) {
    let syncingCategoryScroll = false;

    const syncCategoryRows = (source, target) => {
        if (syncingCategoryScroll) return;
        syncingCategoryScroll = true;
        target.scrollLeft = source.scrollLeft;
        requestAnimationFrame(() => { syncingCategoryScroll = false; });
    };

    categoryIconsRow.addEventListener('scroll', () => syncCategoryRows(categoryIconsRow, categoryNamesRow), { passive: true });
    categoryNamesRow.addEventListener('scroll', () => syncCategoryRows(categoryNamesRow, categoryIconsRow), { passive: true });
    [...categoryIconsRow.querySelectorAll('.home-category'), ...categoryNamesRow.querySelectorAll('.sticky-category-name')]
        .forEach(link => link.addEventListener('click', event => {
            event.preventDefault();
            const selectedIndex = link.dataset.categoryIndex;
            document.querySelectorAll('.home-category, .sticky-category-name').forEach(category => {
                category.classList.toggle('active', category.dataset.categoryIndex === selectedIndex);
            });
        }));
}

const productSearch = document.querySelector('.search input');
if (productSearch) {
    const productCards = [...document.querySelectorAll('.product-card')];
    const productSections = [...document.querySelectorAll('.products-section')];
    productSearch.addEventListener('input', () => {
        const query = productSearch.value.trim().toLocaleLowerCase();
        productCards.forEach(card => {
            const searchableText = `${card.querySelector('.product-title')?.textContent || ''} ${card.querySelector('.product-subtitle')?.textContent || ''}`.toLocaleLowerCase();
            card.hidden = query !== '' && !searchableText.includes(query);
        });
        productSections.forEach(section => {
            const cards = [...section.querySelectorAll('.product-card')];
            if (cards.length) section.hidden = cards.every(card => card.hidden);
        });
    });
}
