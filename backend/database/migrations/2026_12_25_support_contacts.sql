-- Real support channels for the AI support screen (phone + WhatsApp).
INSERT INTO `app_config` (`config_key`,`config_value`)
VALUES ('SUPPORT_PHONE_NUMBER','+1 559 741 3428')
ON DUPLICATE KEY UPDATE `config_value` = '+1 559 741 3428';

INSERT INTO `app_config` (`config_key`,`config_value`)
VALUES ('SUPPORT_WHATSAPP_NUMBER','+1 559 741 3428')
ON DUPLICATE KEY UPDATE `config_value` = '+1 559 741 3428';
