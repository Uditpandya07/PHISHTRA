browser.runtime.sendNativeMessage("application.id", { url: window.location.href }, function(response) {
    if (response && response.blocked) {
        // S19-T3: Display inline warning banner
        const banner = document.createElement('div');
        banner.style.position = 'fixed';
        banner.style.top = '0';
        banner.style.left = '0';
        banner.style.width = '100%';
        banner.style.backgroundColor = 'rgba(255, 59, 48, 0.95)';
        banner.style.color = 'white';
        banner.style.padding = '16px';
        banner.style.textAlign = 'center';
        banner.style.zIndex = '999999';
        banner.style.fontFamily = 'system-ui, -apple-system, sans-serif';
        banner.style.fontWeight = 'bold';
        
        banner.innerHTML = `
            🚨 Phishtra Warning: This site has been identified as a phishing threat.
            <button id="phishtra-override" style="margin-left: 16px; padding: 4px 12px; background: white; color: red; border: none; border-radius: 4px; cursor: pointer;">
                Continue Anyway
            </button>
        `;
        
        document.body.appendChild(banner);
        
        document.getElementById('phishtra-override').addEventListener('click', () => {
            banner.remove();
        });
    }
});
