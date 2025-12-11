// Variables globales
let map;
let quartiersData = [];
let currentSort = { column: 0, ascending: true };
let markers = []; 
// ========================================
// UTILITY: CALCULATE POLYGON AREA
// ========================================
// Calculate geographic polygon area in square kilometers
// Uses spherical excess formula for lat/lon coordinates
function calculatePolygonArea(coordinates) {
    if (!coordinates || !coordinates[0] || coordinates[0].length < 3) return 0;
    
    const coords = coordinates[0]; // Get outer ring
    let area = 0;
    
    // Convert to radians and calculate area
    for (let i = 0; i < coords.length - 1; i++) {
        const [lon1, lat1] = coords[i];
        const [lon2, lat2] = coords[i + 1];
        
        area += (lon2 - lon1) * (2 + Math.sin(lat1 * Math.PI / 180) + Math.sin(lat2 * Math.PI / 180));
    }
    
    // Convert to km² (Earth radius = 6371 km)
    const earthRadius = 6371;
    area = Math.abs(area * earthRadius * earthRadius * Math.PI / 360);
    
    return area;
}

// ========================================
// 1. APPLICATION INITIALIZATION
// ========================================
// Initialize the application when the page loads
document.addEventListener('DOMContentLoaded', function() {
    initMap();
    loadData();
    initEventListeners();
});

// ========================================
// 2. MAP INITIALIZATION
// ========================================
// Create interactive map centered on Tunis with layer controls
function initMap() {
    map = L.map('map').setView([36.8065, 10.1815], 11);
    
    // OpenStreetMap base layer (default)
    const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(map);
    
    // Satellite imagery layer
    const satelliteLayer = L.tileLayer('https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        attribution: '© Google',
        maxZoom: 20
    });
    
    // Layer control to switch between map views
    const baseMaps = {
        "🗺️ Plan": osmLayer,
        "🛰️ Satellite": satelliteLayer
    };
    
    L.control.layers(baseMaps).addTo(map);
}

// ========================================
// 3. LOAD GEOJSON DATA FROM FILES
// ========================================
// Load multi-year NDVI data and populate application
async function loadData() {
    try {
        // Dynamically detect available years 
        const possibleYears = [2020, 2021, 2022, 2023, 2024];
        const allYearsData = [];
        
        // Load all available years (2020-2024)
        for (const year of possibleYears) {
            try {
                const response = await fetch(`data/ndvi_${year}.geojson`);
                if (response.ok) {
                    const data = await response.json();
                    allYearsData.push({ year, data });
                }
            } catch (e) {
                console.warn(`Data for year ${year} not found.`);
            }
        }
        
        if (allYearsData.length === 0) {
            throw new Error('No NDVI data files found');
        }
        
        // Determine the most recent year with available data
        const latestYear = Math.max(...allYearsData.map(d => d.year));
        const geojsonDataLatest = allYearsData.find(d => d.year === latestYear).data;
        
        // Process district data: normalize property names and calculate metrics
        quartiersData = geojsonDataLatest.features.map(feature => {
            const props = feature.properties;
            
            // Calculate area from polygon coordinates
            const area_km2 = calculatePolygonArea(feature.geometry.coordinates);
            
            // Calculate green space per capita
            // Estimate: NDVI × area × 1,000,000 (m²/km²) / population
            // This gives approximate green vegetation coverage per person
            const green_space_m2_per_capita = props.population > 0 
                ? (props.ndvi_mean * area_km2 * 1000000) / props.population 
                : 0;
            
            // Map GEE properties to our expected format
            return {
                ...feature,
                properties: {
                    nom: props.nom,
                    population: props.population,
                    gouvernorat: props.gouvernorat,
                    delegation: props.delegation || props.nom,
                    ndvi_moyen: props.ndvi_mean || props.ndvi_moyen,
                    ndvi_min: props.ndvi_min,
                    ndvi_max: props.ndvi_max,
                    ndvi_stddev: props.ndvi_stdDev || props.ndvi_stddev,
                    surface_km2: area_km2,
                    espaces_verts_m2_hab: green_space_m2_per_capita,
                    type_zone: props.type_zone || ''
                }
            };
        });
        
        // Store historical data for evolution chart
        window.historicalData = allYearsData;
        
        // Display districts on map
        displayQuartiersOnMap();
        
        // Calculer et afficher les KPIs
        updateDashboard();
        
        // Populate UI components with loaded data
        fillTable();
        fillSimulatorSelect();
        populateDistrictDropdown();
        fillCitizenQuartierSelect();
        
    } catch (error) {
        alert(' Error loading data: ' + error.message + '\n\nPlease make sure you\'re running a local server.');
    }
}


// ========================================
// 4. DISPLAY DISTRICTS ON MAP
// ========================================
// Create colored circle markers for each district based on NDVI
function displayQuartiersOnMap() {
    quartiersData.forEach(feature => {
        const props = feature.properties;
        const rank = getRank(props.nom);
        const badge = getNDVIBadge(props.ndvi_moyen);
        
        // Calculate polygon center for marker placement
        const coords = feature.geometry.coordinates[0];
        const lats = coords.map(c => c[1]);
        const lngs = coords.map(c => c[0]);
        const centerLat = lats.reduce((a, b) => a + b) / lats.length;
        const centerLng = lngs.reduce((a, b) => a + b) / lngs.length;
        
        // Create colored circle marker based on NDVI value
        const marker = L.circleMarker([centerLat, centerLng], {
            radius: 10,
            fillColor: getNDVIColor(props.ndvi_moyen),
            color: '#fff',
            weight: 2,
            opacity: 1,
            fillOpacity: 0.85
        }).addTo(map);
        
        // Store marker reference for search functionality
        markers.push({
            marker: marker,
            nom: props.nom,
            coords: [centerLat, centerLng]
        });
        
        // Create informative popup with district details
        const popupContent = `
            <div class="popup-content">
                <h3 class="popup-title">${props.nom}</h3>
                <div class="popup-info">
                    <strong>🏆 Classement:</strong> ${rank}<br>
                    <strong>📊 NDVI moyen:</strong> ${props.ndvi_moyen ? props.ndvi_moyen.toFixed(3) : 'N/A'}<br>
                    <strong>📈 NDVI min/max:</strong> ${props.ndvi_min ? props.ndvi_min.toFixed(3) : 'N/A'} - ${props.ndvi_max ? props.ndvi_max.toFixed(3) : 'N/A'}<br>
                    <strong>👥 Population:</strong> ${props.population ? props.population.toLocaleString('fr-FR') : 'N/A'}<br>
                    <strong>🌳 m²/habitant:</strong> ${props.espaces_verts_m2_hab ? props.espaces_verts_m2_hab.toFixed(1) : 'N/A'}<br>
                    <strong>📍 Surface:</strong> ${props.surface_km2 ? props.surface_km2.toFixed(2) : 'N/A'} km²
                </div>
                <span class="popup-badge ${badge.class}">${badge.text}</span>
            </div>
        `;
        
        marker.bindPopup(popupContent);
        
        // Effet hover sur le marqueur
        marker.on({
            mouseover: function(e) {
                this.setStyle({
                    radius: 14,
                    weight: 3
                });
            },
            mouseout: function(e) {
                this.setStyle({
                    weight: 2
                });
            }
        });
    });
}

// ========================================
// 5. DETERMINE NDVI COLOR
// ========================================
// Return color based on vegetation index thresholds
function getNDVIColor(ndvi) {
    if (ndvi >= 0.15) return '#1a9850'; // Good - Green
    if (ndvi >= 0.12) return '#fee08b'; // Average - Yellow
    return '#d73027';                   // Low - Red
}

// ========================================
// 6. GET NDVI STATUS BADGE
// ========================================
// Return text label and CSS class for NDVI value
function getNDVIBadge(ndvi) {
    if (ndvi >= 0.15) return { text: 'Good', class: 'badge-excellent' };
    if (ndvi >= 0.12) return { text: 'Average', class: 'badge-moyen' };
    return { text: 'Low', class: 'badge-faible' };
}

// ========================================
// 7. CALCULATE DISTRICT RANK
// ========================================
// Determine district ranking by NDVI value
function getRank(quartierNom) {
    const sorted = [...quartiersData].sort((a, b) => 
        b.properties.ndvi_moyen - a.properties.ndvi_moyen
    );
    const rank = sorted.findIndex(q => q.properties.nom === quartierNom) + 1;
    return `${rank}/${quartiersData.length}`;
}

// ========================================
// 8. UPDATE DASHBOARD KPIs AND CHARTS
// ========================================
// Calculate and display key performance indicators
function updateDashboard() {
    // Calculer les statistiques
    const ndviValues = quartiersData.map(q => q.properties.ndvi_moyen);
    const moyenneNDVI = (ndviValues.reduce((a, b) => a + b, 0) / ndviValues.length).toFixed(3);
    
    const sorted = [...quartiersData].sort((a, b) => 
        b.properties.ndvi_moyen - a.properties.ndvi_moyen
    );
    
    const quartierVert = sorted[0].properties.nom;
    const quartierDesert = sorted[sorted.length - 1].properties.nom;
    const ecartNDVI = (sorted[0].properties.ndvi_moyen - sorted[sorted.length - 1].properties.ndvi_moyen).toFixed(3);
    
    // Afficher dans le DOM
    document.getElementById('ndvi-moyen').textContent = moyenneNDVI;
    document.getElementById('quartier-vert').textContent = quartierVert;
    document.getElementById('quartier-desert').textContent = quartierDesert;
    document.getElementById('ecart-ndvi').textContent = ecartNDVI;
    
    // Créer les graphiques visuels
    createCharts();
}

// ========================================
// 8B. CREATE VISUAL CHARTS
// ========================================
// Generate pie chart and evolution chart using Chart.js
function createCharts() {
    // Graphique camembert
    createPieChart();
    
    // Graphique d'évolution temporelle
    createEvolutionChart();
}

function createPieChart() {
    const pieCanvas = document.getElementById('pie-chart');
    if (!pieCanvas) return;
    
    // Categorize districts by real NDVI values
    const categories = {
        'Good (≥0.15)': 0,
        'Average (0.12-0.15)': 0,
        'Low (<0.12)': 0
    };
    
    quartiersData.forEach(q => {
        const ndvi = q.properties.ndvi_moyen;
        if (ndvi >= 0.15) categories['Good (≥0.15)']++;
        else if (ndvi >= 0.12) categories['Average (0.12-0.15)']++;
        else categories['Low (<0.12)']++;
    });
    
    const total = quartiersData.length;
    const colors = ['#10b981', '#fbbf24', '#ef4444'];
    
    new Chart(pieCanvas, {
        type: 'doughnut',
        data: {
            labels: Object.keys(categories),
            datasets: [{
                data: Object.values(categories),
                backgroundColor: colors,
                borderColor: '#fff',
                borderWidth: 4,
                hoverOffset: 15
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '65%',
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        padding: 20,
                        font: {
                            size: 13,
                            weight: '600'
                        },
                        usePointStyle: true,
                        pointStyle: 'circle',
                        generateLabels: function(chart) {
                            const data = chart.data;
                            return data.labels.map((label, i) => {
                                // Extract just the category name (Good, Average, Low)
                                const categoryName = label.split(' ')[0];
                                return {
                                    text: categoryName,
                                    fillStyle: data.datasets[0].backgroundColor[i],
                                    hidden: false,
                                    index: i
                                };
                            });
                        }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            const value = context.parsed;
                            const percentage = ((value / total) * 100).toFixed(1);
                            return `${context.label}: ${value} quartiers (${percentage}%)`;
                        }
                    }
                }
            }
        }
    });
}

// ========================================
// 9. POPULATE COMPARATIVE TABLE
// ========================================
// Fill table with district data sorted by NDVI
function fillTable() {
    const tableBody = document.getElementById('table-body');
    tableBody.innerHTML = '';
    
    // Trier par NDVI décroissant
    const sorted = [...quartiersData].sort((a, b) => 
        b.properties.ndvi_moyen - a.properties.ndvi_moyen
    );
    
    sorted.forEach((quartier, index) => {
        const props = quartier.properties;
        const rank = index + 1;
        const badge = getNDVIBadge(props.ndvi_moyen);
        
        const row = document.createElement('tr');
        row.style.cursor = 'pointer';
        row.title = 'Cliquer pour zoomer sur la carte';
        
        // Ajouter événement clic pour zoomer sur la carte
        row.addEventListener('click', function() {
            const marker = markers.find(m => m.nom === props.nom);
            if (marker) {
                map.setView(marker.coords, 14, { animate: true });
                setTimeout(() => marker.marker.openPopup(), 500);
                
                // Animation flash
                marker.marker.setStyle({ radius: 18, weight: 4 });
                setTimeout(() => marker.marker.setStyle({ radius: 10, weight: 2 }), 300);
            }
        });
        
        row.innerHTML = `
            <td>
                <span class="rank-badge rank-${rank <= 3 ? rank : 'other'}">${rank}</span>
            </td>
            <td><strong>${props.nom}</strong></td>
            <td>
                <div style="display: flex; align-items: center; gap: 10px;">
                    <strong>${props.ndvi_moyen.toFixed(3)}</strong>
                    <div class="ndvi-bar" style="flex: 1;">
                        <div class="ndvi-fill" style="width: ${props.ndvi_moyen * 100}%; background: ${getNDVIColor(props.ndvi_moyen)}"></div>
                    </div>
                </div>
            </td>
            <td>${props.population.toLocaleString('fr-FR')}</td>
            <td>${props.espaces_verts_m2_hab ? props.espaces_verts_m2_hab.toFixed(1) : 'N/A'}</td>
            <td><span class="popup-badge ${badge.class}">${badge.text}</span></td>
        `;
        
        tableBody.appendChild(row);
    });
}

// ========================================
// 10. SORT TABLE BY COLUMN
// ========================================
// Enable column header click to sort table data
function sortTable(columnIndex) {
    const tableBody = document.getElementById('table-body');
    const rows = Array.from(tableBody.getElementsByTagName('tr'));
    
    // Déterminer l'ordre de tri
    if (currentSort.column === columnIndex) {
        currentSort.ascending = !currentSort.ascending;
    } else {
        currentSort.column = columnIndex;
        currentSort.ascending = true;
    }
    
    // Trier les lignes
    rows.sort((a, b) => {
        let aValue, bValue;
        
        switch(columnIndex) {
            case 0: // Classement
                aValue = parseInt(a.cells[0].textContent);
                bValue = parseInt(b.cells[0].textContent);
                break;
            case 1: // Quartier
                aValue = a.cells[1].textContent;
                bValue = b.cells[1].textContent;
                break;
            case 2: // NDVI
                aValue = parseFloat(a.cells[2].textContent);
                bValue = parseFloat(b.cells[2].textContent);
                break;
            case 3: // Population
                aValue = parseInt(a.cells[3].textContent.replace(/\s/g, ''));
                bValue = parseInt(b.cells[3].textContent.replace(/\s/g, ''));
                break;
            case 4: // m²/hab
                aValue = parseFloat(a.cells[4].textContent) || 0;
                bValue = parseFloat(b.cells[4].textContent) || 0;
                break;
        }
        
        if (typeof aValue === 'string') {
            return currentSort.ascending ? 
                aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
        } else {
            return currentSort.ascending ? aValue - bValue : bValue - aValue;
        }
    });
    
    // Réafficher les lignes triées
    tableBody.innerHTML = '';
    rows.forEach(row => tableBody.appendChild(row));
}

// ========================================
// 11. EXPORT DATA TO CSV
// ========================================
// Generate and download CSV file with all district data
function exportToCSV() {
    // Créer l'en-tête CSV
    const headers = ['Classement', 'Quartier', 'NDVI_Moyen', 'NDVI_Min', 'NDVI_Max', 'Population', 'Espaces_Verts_m2_hab', 'Surface_km2'];
    
    // Trier par NDVI
    const sorted = [...quartiersData].sort((a, b) => 
        b.properties.ndvi_moyen - a.properties.ndvi_moyen
    );
    
    // Créer les lignes CSV
    const rows = sorted.map((quartier, index) => {
        const props = quartier.properties;
        return [
            index + 1,
            props.nom,
            props.ndvi_moyen,
            props.ndvi_min,
            props.ndvi_max,
            props.population,
            props.espaces_verts_m2_hab || '',
            props.surface_km2
        ].join(',');
    });
    
    // Combiner en CSV
    const csv = [headers.join(','), ...rows].join('\n');
    
    // Télécharger le fichier
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'u_green_ndvi.csv';
    link.click();
}

// ========================================
// 12. ENVIRONMENTAL IMPACT SIMULATOR
// ========================================
// Populate district selector in simulator
function fillSimulatorSelect() {
    const select = document.getElementById('quartier-select');
    
    // Trier par ordre alphabétique
    const sorted = [...quartiersData].sort((a, b) => 
        a.properties.nom.localeCompare(b.properties.nom)
    );
    
    sorted.forEach(quartier => {
        const option = document.createElement('option');
        option.value = quartier.properties.nom;
        option.textContent = quartier.properties.nom;
        select.appendChild(option);
    });
}

function simulateImpact() {
    const quartierNom = document.getElementById('quartier-select').value;
    const nbArbres = parseInt(document.getElementById('arbres-input').value);
    
    if (!quartierNom) {
        alert('Please select a district');
        return;
    }
    
    if (nbArbres <= 0) {
        alert('Number of trees must be positive');
        return;
    }
    
    // Find district
    const quartier = quartiersData.find(q => q.properties.nom === quartierNom);
    if (!quartier) return;
    
    const props = quartier.properties;
    
    // Apply urban survival rate (75% typical for newly planted trees)
    const survivingTrees = Math.round(nbArbres * 0.75);
    
    // Simplified estimate: each mature tree adds ~0.0001 to NDVI per km²
    // (educational model for demonstration purposes)
    const impactNDVI = (survivingTrees * 0.0001) / props.surface_km2;
    const nouveauNDVI = Math.min(props.ndvi_moyen + impactNDVI, 1.0); // Max = 1.0
    const amelioration = ((nouveauNDVI - props.ndvi_moyen) / props.ndvi_moyen * 100).toFixed(1);
    
    // CO2 estimate (15-25kg CO2/year per tree depending on species)
    // Using average 20kg = 0.02 tons per tree
    const co2Min = (survivingTrees * 0.015).toFixed(1); // 15kg = 0.015 tons
    const co2Max = (survivingTrees * 0.025).toFixed(1); // 25kg = 0.025 tons
    
    // Display results
    const resultsDiv = document.getElementById('simulator-results');
    resultsDiv.innerHTML = `
        <h3 style="color: var(--primary); margin-bottom: 15px; font-weight: 700; font-size: 1.3rem;">Simulation Results</h3>
        
        <div class="result-item">
            <span class="result-label">Trees to be planted</span>
            <span class="result-value">${nbArbres.toLocaleString('en-US')}</span>
        </div>
        <div class="result-item">
            <span class="result-label">Expected survival rate</span>
            <span class="result-value">${survivingTrees.toLocaleString('en-US')} trees (75%)</span>
        </div>
        
        <div style="margin: 15px 0; padding-top: 15px; border-top: 1px solid #e0e0e0;"></div>
        
        <div class="result-item">
            <span class="result-label">Current vegetation index</span>
            <span class="result-value">${props.ndvi_moyen.toFixed(3)}</span>
        </div>
        <div class="result-item">
            <span class="result-label">Projected vegetation index</span>
            <span class="result-value">${nouveauNDVI.toFixed(3)}</span>
        </div>
        <div class="result-item">
            <span class="result-label">Expected improvement</span>
            <span class="result-value" style="color: var(--success);">+${amelioration}%</span>
        </div>
        
        <div style="margin: 15px 0; padding-top: 15px; border-top: 1px solid #e0e0e0;"></div>
        
        <div class="result-item">
            <span class="result-label">Annual CO₂ absorption</span>
            <span class="result-value">${co2Min} - ${co2Max} tons/year</span>
        </div>
        
        <div style="margin-top: 20px; padding: 15px 18px; background: #f8f9fa; border-radius: 8px; font-size: 0.9rem; color: #495057; border-left: 4px solid #6c757d; line-height: 1.6;">
            <strong>Note:</strong> Results are estimates for educational purposes. Real outcomes depend on tree species selection, local climate conditions, soil quality, and long-term maintenance programs. Calculations assume mature trees (10-20 years) and typical urban survival rates.
        </div>
    `;
}

// ========================================
// 13. INITIALIZE EVENT LISTENERS
// ========================================
// Attach event handlers to interactive elements
function initEventListeners() {
    // Export CSV
    document.getElementById('export-csv').addEventListener('click', exportToCSV);
    
    // Simulateur
    document.getElementById('simulate-btn').addEventListener('click', simulateImpact);
    
    // Dropdown selection de quartier
    const searchInput = document.getElementById('search-input');
    searchInput.addEventListener('change', function(e) {
        if (e.target.value) {
            zoomToDistrict(e.target.value);
        }
    });
    
    // Filtres par catégorie
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            filterByCategory(this.dataset.filter);
        });
    });
    
    // Clic sur ligne du tableau → Zoom sur carte
    setupTableClickToZoom();
    
    // Citizen contribution form submission
    document.getElementById('citizen-form').addEventListener('submit', handleCitizenFormSubmit);
}

// ========================================
// 14. DISTRICT DROPDOWN SELECTOR
// ========================================
// Populate and handle district selection dropdown
function populateDistrictDropdown() {
    const dropdown = document.getElementById('search-input');
    
    // Sort districts alphabetically
    const sortedDistricts = [...quartiersData].sort((a, b) => 
        a.properties.nom.localeCompare(b.properties.nom)
    );
    
    // Add options
    sortedDistricts.forEach(quartier => {
        const option = document.createElement('option');
        option.value = quartier.properties.nom;
        option.textContent = quartier.properties.nom;
        dropdown.appendChild(option);
    });
}

function zoomToDistrict(districtName) {
    const result = markers.find(m => m.nom === districtName);
    
    if (result) {
        map.setView(result.coords, 14, { animate: true });
        setTimeout(() => result.marker.openPopup(), 500);
    }
}

// ========================================
// 15. TEMPORAL EVOLUTION CHART
// ========================================
// Create multi-year NDVI evolution chart for top districts
function createEvolutionChart() {
    const canvas = document.getElementById('evolution-chart');
    if (!canvas) return;
    
    // Get available years from historicalData
    const availableYears = window.historicalData ? window.historicalData.map(d => d.year).sort() : [];
    
    if (availableYears.length === 0) {
        return;
    }
    
    const datasets = [];
    
    // Select top 5 districts for readability
    const topQuartiers = [...quartiersData]
        .sort((a, b) => b.properties.ndvi_moyen - a.properties.ndvi_moyen)
        .slice(0, 5);
    
    topQuartiers.forEach((q, index) => {
        const districtName = q.properties.nom;
        
        // Assign distinct colors for each district
        const distinctColors = [
            '#1a9850', // Dark green
            '#66bd63', // Medium green
            '#fee08b', // Yellow
            '#fc8d59', // Orange
            '#d73027'  // Red
        ];
        const color = distinctColors[index];
        
        // Extract real NDVI values for this district across all years
        const data = availableYears.map(year => {
            const yearData = window.historicalData.find(d => d.year === year);
            if (!yearData) return null;
            
            const feature = yearData.data.features.find(f => f.properties.nom === districtName);
            return feature ? feature.properties.ndvi_mean : null;
        }).filter(val => val !== null);
        
        datasets.push({
            label: districtName,
            data: data,
            borderColor: color,
            backgroundColor: color + '33',
            borderWidth: 3,
            tension: 0.4,
            fill: false,
            pointRadius: 5,
            pointHoverRadius: 8
        });
    });
    
    new Chart(canvas, {
        type: 'line',
        data: {
            labels: availableYears,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        padding: 15,
                        font: { size: 11 }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            let label = context.dataset.label || '';
                            if (label) label += ': ';
                            label += context.parsed.y.toFixed(3);
                            return label;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 0.3,
                    title: {
                        display: true,
                        text: 'NDVI'
                    },
                    grid: {
                        color: 'rgba(0, 0, 0, 0.05)'
                    },
                    ticks: {
                        callback: function(value) {
                            return value.toFixed(2);
                        }
                    }
                },
                x: {
                    title: {
                        display: true,
                        text: 'Année'
                    },
                    grid: {
                        display: false
                    }
                }
            }
        }
    });
}

// ========================================
// 16. FILTER TABLE BY NDVI CATEGORY
// ========================================
function filterByCategory(category) {
    
    // Filter map markers based on vegetation category
    markers.forEach(m => {
        const quartier = quartiersData.find(q => q.properties.nom === m.nom);
        if (!quartier) return;
        
        const ndvi = quartier.properties.ndvi_moyen;
        let show = true;
        
        if (category === 'all') show = true;
        else if (category === 'excellent') show = ndvi >= 0.15;
        else if (category === 'bon') show = ndvi >= 0.12 && ndvi < 0.15;
        else if (category === 'moyen') show = ndvi >= 0.12 && ndvi < 0.15;
        else if (category === 'faible') show = ndvi < 0.12;
        
        if (show) {
            m.marker.setStyle({ opacity: 1, fillOpacity: 0.85 });
        } else {
            m.marker.setStyle({ opacity: 0.2, fillOpacity: 0.2 });
        }
    });
    
    // Filter table rows based on selected category
    const rows = document.querySelectorAll('#table-body tr');
    
    rows.forEach(row => {
        if (!row.cells || row.cells.length < 3) return;
        
        const ndviCell = row.cells[2];
        const strongElement = ndviCell.querySelector('strong');
        
        if (!strongElement) {
            return;
        }
        
        const ndviText = strongElement.textContent;
        const ndvi = parseFloat(ndviText);
        
        let show = true;
        
        if (category === 'all') show = true;
        else if (category === 'excellent') show = ndvi >= 0.15;
        else if (category === 'bon') show = ndvi >= 0.12 && ndvi < 0.15;
        else if (category === 'moyen') show = ndvi >= 0.12 && ndvi < 0.15;
        else if (category === 'faible') show = ndvi < 0.12;
        
        row.style.display = show ? '' : 'none';
    });
}

// ========================================
// 17. CLIC TABLEAU → ZOOM CARTE
// ========================================
function setupTableClickToZoom() {
    // Cette fonction sera appelée après fillTable
    // On attachera les événements dans fillTable directement
}

// ========================================
// 18. CITIZEN CONTRIBUTION FORM
// ========================================
// Populate district dropdown in contribution form
function fillCitizenQuartierSelect() {
    const select = document.getElementById('citizen-quartier');
    
    const sorted = [...quartiersData].sort((a, b) => 
        a.properties.nom.localeCompare(b.properties.nom)
    );
    
    sorted.forEach(q => {
        const option = document.createElement('option');
        option.value = q.properties.nom;
        option.textContent = q.properties.nom;
        select.appendChild(option);
    });
}

// Stockage local des contributions
let citizenContributions = JSON.parse(localStorage.getItem('citizenContributions') || '[]');

function handleCitizenFormSubmit(e) {
    e.preventDefault();
    
    const formData = {
        id: Date.now(),
        name: document.getElementById('citizen-name').value,
        email: document.getElementById('citizen-email').value,
        quartier: document.getElementById('citizen-quartier').value,
        rating: document.querySelector('input[name="rating"]:checked').value,
        opinion: document.getElementById('citizen-opinion').value,
        recommendations: document.getElementById('citizen-recommendations').value,
        date: new Date().toISOString()
    };
    
    // Sauvegarder dans localStorage
    citizenContributions.unshift(formData);
    localStorage.setItem('citizenContributions', JSON.stringify(citizenContributions));
    
    // Afficher message de succès
    const messageDiv = document.getElementById('form-message');
    messageDiv.className = 'form-message success';
    messageDiv.textContent = 'Merci pour votre contribution ! Votre avis a été enregistré avec succès.';
    messageDiv.style.display = 'block';
    
    // Réinitialiser le formulaire
    document.getElementById('citizen-form').reset();
    
    // Mettre à jour la liste des contributions
    displayContributions();
    
    // Masquer le message après 5 secondes
    setTimeout(() => {
        messageDiv.style.display = 'none';
    }, 5000);
    
    // Scroll vers le message
    messageDiv.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// ========================================
// GLOBAL FUNCTION FOR TABLE SORTING
// ========================================
// Expose sortTable function for HTML onclick handlers
window.sortTable = sortTable;
